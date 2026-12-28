#include <stdint.h>
#include <stdio.h>
#include <string.h>
#ifdef __APPLE__
#include <Security/Security.h>
#include <CommonCrypto/CommonDigest.h>
#include <curl/curl.h>
#include <pthread.h>
#include <stdlib.h>

typedef struct { char bytes[4096]; size_t n; } Reply;
static size_t collect(char *ptr, size_t size, size_t count, void *ctx) {
    Reply *r=ctx;
    size_t n=size*count;
    if (n>sizeof(r->bytes)-r->n) return 0;
    memcpy(r->bytes+r->n,ptr,n);
    r->n+=n;
    return n;
}

static long request(const char *origin, const char *path, const char *token,
                    const uint8_t *body, size_t len, Reply *reply) {
    char url[384], auth[128], from[320];
    snprintf(url,sizeof url,"%s/api/%s",origin,path);
    snprintf(from,sizeof from,"Origin: %s",origin);
    CURL *c=curl_easy_init();
    if (!c) return 0;
    struct curl_slist *headers=curl_slist_append(NULL,from);
    if (token) {
        snprintf(auth,sizeof auth,"Authorization: Bearer %.64s",token);
        headers=curl_slist_append(headers,auth);
    }
    curl_easy_setopt(c,CURLOPT_URL,url);
    curl_easy_setopt(c,CURLOPT_HTTPHEADER,headers);
    curl_easy_setopt(c,CURLOPT_TIMEOUT_MS,5000L);
    curl_easy_setopt(c,CURLOPT_NOSIGNAL,1L);
    curl_easy_setopt(c,CURLOPT_NOPROXY,"127.0.0.1");
    curl_easy_setopt(c,CURLOPT_WRITEFUNCTION,collect);
    curl_easy_setopt(c,CURLOPT_WRITEDATA,reply);
    if (body) {
        curl_easy_setopt(c,CURLOPT_POSTFIELDS,body);
        curl_easy_setopt(c,CURLOPT_POSTFIELDSIZE,(long)len);
    }
    long status=0;
    if (curl_easy_perform(c)==CURLE_OK) curl_easy_getinfo(c,CURLINFO_RESPONSE_CODE,&status);
    curl_easy_cleanup(c);
    curl_slist_free_all(headers);
    return status;
}

// Use the server origin as the Keychain account; never store bearer tokens
// in the genealogy database, arguments, or browser history.
// Accessed only by the desktop UI thread. If Keychain is unavailable,
// retain the approved identity until retry, disconnect or process exit.
static char temporary_origin[256], temporary_token[65];
// Keep the original service so existing account links survive the rename.
#define SERVICE "Family Blood desktop"
enum { KC_ADD=1, KC_UPDATE, KC_OPEN, KC_UNLOCK, KC_NO_GUI };
static int keychain_step;
static OSStatus keychain_status;

static void clear_temporary(void) {
    memset_s(temporary_token,sizeof temporary_token,0,sizeof temporary_token);
    temporary_origin[0]=0;
}

static OSStatus credential_result(const char *origin, int mode, char *token) {
    CFStringRef account=CFStringCreateWithCString(NULL,origin,kCFStringEncodingUTF8);
    if (!account) return errSecParam;
    const void *keys[]={kSecClass,kSecAttrService,kSecAttrAccount};
    const void *values[]={kSecClassGenericPassword,CFSTR(SERVICE),account};
    CFDictionaryRef query=CFDictionaryCreate(NULL,keys,values,3,&kCFTypeDictionaryKeyCallBacks,&kCFTypeDictionaryValueCallBacks);
    CFRelease(account);
    OSStatus rc;
    if (mode==0) {
        CFMutableDictionaryRef q=CFDictionaryCreateMutableCopy(NULL,0,query);
        CFDictionarySetValue(q,kSecReturnData,kCFBooleanTrue);
        CFDataRef data=NULL;
        rc=SecItemCopyMatching(q,(CFTypeRef *)&data);
        if (rc==errSecSuccess && data && CFDataGetLength(data)==64) {
            memcpy(token,CFDataGetBytePtr(data),64);
        } else if (rc==errSecSuccess) rc=errSecDecode;
        if (data) CFRelease(data);
        CFRelease(q);
    } else if (mode==1) {
        CFDataRef data=CFDataCreate(NULL,(const UInt8*)token,64);
        CFMutableDictionaryRef q=CFDictionaryCreateMutableCopy(NULL,0,query);
        CFDictionarySetValue(q,kSecValueData,data);
        keychain_step=KC_ADD;
        rc=SecItemAdd(q,NULL);
        if (rc==errSecDuplicateItem) {
            const void *key=kSecValueData, *value=data;
            CFDictionaryRef attrs=CFDictionaryCreate(NULL,&key,&value,1,&kCFTypeDictionaryKeyCallBacks,&kCFTypeDictionaryValueCallBacks);
            keychain_step=KC_UPDATE;
            rc=SecItemUpdate(query,attrs);
            CFRelease(attrs);
        }
        CFRelease(q);
        CFRelease(data);
    } else {
        rc=SecItemDelete(query);
        if (rc==errSecItemNotFound) rc=errSecSuccess;
    }
    CFRelease(query);
    return rc;
}

static int credentials(const char *origin,int mode,char *token) {
    keychain_status=credential_result(origin,mode,token);
    if (keychain_status!=errSecSuccess && keychain_status!=errSecItemNotFound) {
        CFStringRef reason=SecCopyErrorMessageString(keychain_status,NULL);
        char message[512]={0};
        if (reason) {
            CFStringGetCString(reason,message,sizeof message,kCFStringEncodingUTF8);
            CFRelease(reason);
        }
        fprintf(stderr,"Branchfolk Keychain %s (%d): %s\n",
                mode==1?"save":mode==2?"delete":"read",(int)keychain_status,message);
    }
    return keychain_status==errSecSuccess;
}

// This ad-hoc macOS executable uses the file-based login Keychain. Its
// interaction flag is process-wide. Only the UI thread accesses Keychain.
#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
// Never bring up an unlock or item access dialog during automatic restore.
// The file-based Keychain needs the legacy interaction guard. Leave explicit
// "Use saved login" interactive and restore the previous setting on failure.
static int quiet_read(const char *origin,char *token) {
    Boolean allowed=false;
    OSStatus rc=SecKeychainGetUserInteractionAllowed(&allowed);
    if (rc==errSecSuccess && allowed) rc=SecKeychainSetUserInteractionAllowed(false);
    if (rc==errSecSuccess) {
        rc=credential_result(origin,0,token);
        if (allowed) SecKeychainSetUserInteractionAllowed(true);
    }
    keychain_status=rc;
    return rc==errSecSuccess;
}

// Retry against the file-based default Keychain explicitly. Never ask Blood
// for a password; macOS owns any unlock or item access dialog.
static OSStatus save_to_default(const char *origin) {
    SecKeychainRef kc=NULL;
    keychain_step=KC_OPEN;
    OSStatus rc=SecKeychainCopyDefault(&kc);
    if (rc!=errSecSuccess) return rc;
    SecKeychainStatus state=0;
    rc=SecKeychainGetStatus(kc,&state);
    if (rc==errSecSuccess && !(state & kSecUnlockStateStatus)) {
        keychain_step=KC_UNLOCK;
        rc=SecKeychainUnlock(kc,0,NULL,false);
    }
    if (rc==errSecSuccess) {
        keychain_step=KC_ADD;
        UInt32 n=(UInt32)strlen(origin);
        rc=SecKeychainAddGenericPassword(kc,sizeof SERVICE-1,SERVICE,n,origin,64,temporary_token,NULL);
        if (rc==errSecDuplicateItem) {
            keychain_step=KC_UPDATE;
            SecKeychainItemRef item=NULL;
            rc=SecKeychainFindGenericPassword(kc,sizeof SERVICE-1,SERVICE,n,origin,NULL,NULL,&item);
            if (rc==errSecSuccess) {
                rc=SecKeychainItemModifyAttributesAndData(item,NULL,64,temporary_token);
                CFRelease(item);
            }
        }
    }
    CFRelease(kc);
    return rc;
}

static int retry_save(const char *origin) {
    Boolean allowed=true;
    keychain_step=KC_OPEN;
    OSStatus rc=SecKeychainGetUserInteractionAllowed(&allowed);
    if (rc==errSecSuccess && !allowed) rc=SecKeychainSetUserInteractionAllowed(true);
    if (rc==errSecSuccess) {
        rc=save_to_default(origin);
        if (!allowed) SecKeychainSetUserInteractionAllowed(false);
    }
    keychain_status=rc;
    if (rc!=errSecSuccess)
        fprintf(stderr,"Branchfolk Keychain retry (step %d): %d\n",keychain_step,(int)rc);
    return rc==errSecSuccess;
}
#pragma clang diagnostic pop

// The UI owns the current request. A worker owns its copy of the proof and
// never touches Blood buffers or Keychain. Only the UI can commit a login.
typedef struct {
    char origin[256], token[65];
    uint8_t proof[64];
    Reply user;
    int status;
} Exchange;
static pthread_mutex_t lock=PTHREAD_MUTEX_INITIALIZER;
static Exchange *active;
enum { WAITING=-4, BUSY=-5, CONSUMED=-6 };

static void revoke_exchange(Exchange *job) {
    Reply ignored={0};
    if (job->token[0]) request(job->origin,"logout",job->token,(const uint8_t*)"",0,&ignored);
    free(job);
}

static void *exchange(void *arg) {
    Exchange *job=arg;
    Reply reply={0};
    long code=request(job->origin,"exchange",NULL,job->proof,64,&reply);
    int result=code==403 ? WAITING : -1;
    if (code==200 && reply.n==64 && strspn(reply.bytes,"0123456789abcdef")==64) {
        memcpy(job->token,reply.bytes,64);
        result=CONSUMED;
        if (request(job->origin,"me",job->token,NULL,0,&job->user)==200 && job->user.n)
            result=(int)job->user.n;
    }
    pthread_mutex_lock(&lock);
    if (active==job) {
        job->status=result;
        job=NULL;
    }
    pthread_mutex_unlock(&lock);
    if (job) revoke_exchange(job);
    return NULL;
}

static void *discard(void *arg) { revoke_exchange(arg); return NULL; }

static int check(const char *origin,const uint8_t *proof,size_t len,int cancel,uint8_t *out,size_t cap) {
    pthread_mutex_lock(&lock);
    Exchange *job=active;
    if (cancel) {
        active=NULL;
        if (job && job->status==BUSY) job=NULL; // worker cleans up
        pthread_mutex_unlock(&lock);
        if (job) {
            pthread_t tid;
            if (pthread_create(&tid,NULL,discard,job)==0) pthread_detach(tid);
            else free(job);
        }
        return 0;
    }
    if (len!=64 || (job && (strcmp(origin,job->origin) || memcmp(job->proof,proof,64)))) {
        pthread_mutex_unlock(&lock);
        return -1;
    }
    if (!job) {
        job=calloc(1,sizeof *job);
        if (!job) { pthread_mutex_unlock(&lock); return -1; }
        strcpy(job->origin,origin);
        memcpy(job->proof,proof,64);
        job->status=BUSY;
        active=job;
        pthread_t tid;
        if (pthread_create(&tid,NULL,exchange,job)!=0) {
            active=NULL;
            free(job);
            pthread_mutex_unlock(&lock);
            return -1;
        }
        pthread_detach(tid);
    }
    int status=job->status;
    if (status!=BUSY) active=NULL;
    pthread_mutex_unlock(&lock);
    if (status==BUSY) return status;
    if (status>0) {
        if (job->user.n>cap) status=CONSUMED;
        else {
            if (!credentials(origin,1,job->token)) {
                strcpy(temporary_origin,origin);
                memcpy(temporary_token,job->token,sizeof temporary_token);
            }
            memcpy(out,job->user.bytes,job->user.n);
        }
    }
    if (status<0 && job->token[0]) {
        pthread_t tid;
        if (pthread_create(&tid,NULL,discard,job)==0) pthread_detach(tid);
        else free(job);
    } else free(job);
    return status;
}
#endif

int32_t family_device(const char *server,size_t n,const uint8_t *proof,size_t len,
                      uint64_t action,uint8_t *out,size_t cap) {
#ifdef __APPLE__
    if (n==0 || n>255) return -1;
    char origin[256]={0}, token[65]={0};
    memcpy(origin,server,n);
    Reply reply={0};
    if (action==1 || action==3) return check(origin,proof,len,action==3,out,cap);
    if (temporary_token[0]) {
        if (strcmp(origin,temporary_origin)) return -1;
        if (action==5) {
            if (!retry_save(origin)) return -2;
            clear_temporary();
            return 0;
        }
        if (action!=2) return -1;
        long status=request(origin,"logout",temporary_token,(const uint8_t*)"",0,&reply);
        clear_temporary();
        return status==204 || status==401 ? 0 : -3;
    }
    if (action==5) return -1;
    if (action==7 ? !quiet_read(origin,token) : !credentials(origin,0,token)) return -2;
    if (strspn(token,"0123456789abcdef")!=64) return -1;
    if (action==2) {
        long status=request(origin,"logout",token,(const uint8_t*)"",0,&reply);
        if (!credentials(origin,2,token)) return -2;
        return status==204 || status==401 ? 0 : -3;
    }
    if (action==6 || action==7) {
        if (cap<CC_SHA256_DIGEST_LENGTH) return -1;
        CC_SHA256(token,64,out);
        memset_s(token,sizeof token,0,sizeof token);
        return CC_SHA256_DIGEST_LENGTH;
    }
    reply.n=0;
    long status=request(origin,"me",token,NULL,0,&reply);
    if (!status) return -6;
    if (status!=200 || reply.n>cap) return -1;
    memcpy(out,reply.bytes,reply.n);
    return (int32_t)reply.n;
#else
    return -1;
#endif
}

int32_t family_device_status(void) {
#ifdef __APPLE__
    return keychain_status;
#else
    return 0;
#endif
}

int32_t family_device_step(void) {
#ifdef __APPLE__
    // A terminal can display an AppKit window but lack SecurityAgent access.
    if (keychain_status==errSecInteractionNotAllowed) {
        SessionAttributeBits flags=0;
        SecuritySessionId session;
        if (SessionGetInfo(callerSecuritySession,&session,&flags)==errSecSuccess &&
            !(flags & sessionHasGraphicAccess)) return KC_NO_GUI;
    }
    return keychain_step;
#else
    return 0;
#endif
}

// One bounded transfer at a time. The worker owns all network buffers;
// Keychain and the Blood view stay on the main thread.
#ifdef __APPLE__
typedef struct {
    char origin[256], token[65], account[65], title[513];
    unsigned char *body,*reply;
    size_t len, used, capacity;
    int action, result;
} Transfer;
static Transfer *transfer;
static size_t receive_bytes(char *bytes,size_t size,size_t count,void *ctx) {
    Transfer *t=ctx;
    size_t n=size*count;
    if (n>128*1024*1024-t->used) return 0;
    if (t->used+n>t->capacity) {
        size_t cap=2*(t->used+n);
        if(cap>128*1024*1024) cap=128*1024*1024;
        void *p=realloc(t->reply,cap);
        if (!p) return 0;
        t->reply=p;
        t->capacity=cap;
    }
    memcpy(t->reply+t->used,bytes,n);
    t->used+=n;
    return n;
}
static void *perform_transfer(void *context) {
    Transfer *t=context;
    long status=0;
    if (t->action==3) {
        Reply reply={0};
        status=request(t->origin,"me",t->token,NULL,0,&reply);
        if (status==200 && !receive_bytes(reply.bytes,1,reply.n,t)) status=0;
        goto done;
    }
    char url[320],header[1700];
    const char *path=t->action==0?"trees":t->action==1?"tree":"publish";
    snprintf(url,sizeof url,"%s/api/sync/%s",t->origin,path);
    CURL *c=curl_easy_init();
    if (c) {
        snprintf(header,sizeof header,"Origin: %s",t->origin);
        struct curl_slist *h=curl_slist_append(NULL,header);
        snprintf(header,sizeof header,"Authorization: Bearer %.64s",t->token);
        h=curl_slist_append(h,header);
        h=curl_slist_append(h,"Expect:");
        if(t->action==2) {
            snprintf(header,sizeof header,"X-Account: %s",t->account);
            h=curl_slist_append(h,header);
            char *escaped=curl_easy_escape(c,t->title,0);
            if(escaped) {
                snprintf(header,sizeof header,"X-Filename: %s",escaped);
                h=curl_slist_append(h,header);
                curl_free(escaped);
            }
            h=curl_slist_append(h,"Content-Type: application/octet-stream");
        } else h=curl_slist_append(h,"Content-Type: application/json");
        curl_easy_setopt(c,CURLOPT_URL,url);
        curl_easy_setopt(c,CURLOPT_HTTPHEADER,h);
        curl_easy_setopt(c,CURLOPT_NOSIGNAL,1L);
        curl_easy_setopt(c,CURLOPT_NOPROXY,"127.0.0.1");
        curl_easy_setopt(c,CURLOPT_CONNECTTIMEOUT,6L);
        curl_easy_setopt(c,CURLOPT_TIMEOUT,90L);
        curl_easy_setopt(c,CURLOPT_WRITEFUNCTION,receive_bytes);
        curl_easy_setopt(c,CURLOPT_WRITEDATA,t);
        if(t->action) {
            curl_easy_setopt(c,CURLOPT_POSTFIELDS,t->body);
            curl_easy_setopt(c,CURLOPT_POSTFIELDSIZE,(long)t->len);
        }
        if(curl_easy_perform(c)==CURLE_OK) curl_easy_getinfo(c,CURLINFO_RESPONSE_CODE,&status);
        curl_easy_cleanup(c);
        curl_slist_free_all(h);
    }
done:
    memset_s(t->token,65,0,65);
    free(t->body);
    pthread_mutex_lock(&lock);
    t->result=status==200 && t->used ? (int)t->used : status ? -(int)status : -1;
    pthread_mutex_unlock(&lock);
    return NULL;
}
#endif

int32_t family_transfer_start(const char *server,size_t n,const char *account,size_t a,
    const char *title,size_t m,uint64_t action,const uint8_t *body,size_t len) {
#ifdef __APPLE__
    if(transfer || !n || n>255 || a>64 || m>512 || len>33554432 || action>3) return -1;
    Transfer *t=calloc(1,sizeof *t);
    if(!t) return -1;
    memcpy(t->origin,server,n);
    if(a) memcpy(t->account,account,a);
    if(m) memcpy(t->title,title,m);
    if(strspn(t->account,"0123456789abcdef-")!=a) { free(t);return -1; }
    if(action==3) {
        // Bind the response to the exact login checked at startup. Never
        // associate a different Keychain item with this library's identity.
        uint8_t digest[CC_SHA256_DIGEST_LENGTH];
        if(len!=sizeof digest || !quiet_read(t->origin,t->token) ||
           !CC_SHA256(t->token,64,digest) || memcmp(digest,body,sizeof digest)) {
            memset_s(t->token,65,0,65);
            free(t);
            return -2;
        }
        len=0;
    } else if(temporary_token[0] && !strcmp(temporary_origin,t->origin)) memcpy(t->token,temporary_token,64);
    else if(!credentials(t->origin,0,t->token)) { free(t);return -2; }
    if(strspn(t->token,"0123456789abcdef")!=64) { free(t);return -2; }
    t->action=(int)action;
    t->len=len;
    t->body=malloc(len+1);
    if(!t->body) { free(t);return -1; }
    if(len) memcpy(t->body,body,len);
    pthread_t tid;
    if(pthread_create(&tid,NULL,perform_transfer,t)!=0) { free(t->body);free(t);return -1; }
    transfer=t;
    pthread_detach(tid);
    return 1;
#else
    return -1;
#endif
}

int32_t family_transfer_result(uint8_t *out,size_t cap) {
#ifdef __APPLE__
    pthread_mutex_lock(&lock);
    Transfer *t=transfer;
    int status=t?t->result:-1;
    if(t && (status<0 || (status>0 && cap>=t->used))) {
        if(status>0) memcpy(out,t->reply,t->used);
        free(t->reply);
        free(t);
        transfer=NULL;
    }
    pthread_mutex_unlock(&lock);
    return status;
#else
    return -1;
#endif
}
