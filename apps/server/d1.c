// Only the Cloudflare container has the private D1 outbound binding.
// The standalone API and desktop never contact this endpoint.
#include <curl/curl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define D1 "http://storage.internal/d1/"
static long long revision=-1;

struct output { unsigned char *p; size_t left; };
static size_t receive(void *p,size_t size,size_t n,void *arg) {
    struct output *out=arg;
    size_t len=size*n;
    if (len>out->left) return 0;
    if (len) { memcpy(out->p,p,len); out->p+=len; out->left-=len; }
    return len;
}

static int64_t request(const char *url, const void *data, size_t size, void *dest, size_t cap) {
    CURL *c=curl_easy_init();
    if (!c) return -1;
    struct output out={dest,cap};
    long status=0;
    int64_t result=-1;
#define SET(opt,val) if (curl_easy_setopt(c,CURLOPT_##opt,val)!=CURLE_OK) goto done
    SET(URL,url);
    SET(NOSIGNAL,1L);
    SET(TIMEOUT,30L);
    SET(PROXY,"");
    SET(WRITEFUNCTION,receive);
    SET(WRITEDATA,&out);
    if (data) {
        SET(POSTFIELDSIZE,(long)size);
        SET(POSTFIELDS,data);
    }
    if (curl_easy_perform(c)==CURLE_OK && curl_easy_getinfo(c,CURLINFO_RESPONSE_CODE,&status)==CURLE_OK
        && status==200) result=(int64_t)(cap-out.left);
done:
    curl_easy_cleanup(c);
    return result;
}

static long long version(const char *url) {
    char buf[24]={0};
    int64_t n=request(url,NULL,0,buf,sizeof(buf)-1);
    if (n<=0 || n>16 || strspn(buf,"0123456789")!=(size_t)n) return -1;
    return strtoll(buf,NULL,10);
}

int32_t family_d1_open(void) {
    revision=version(D1 "open");
    return revision>=0;
}

int32_t family_d1_active(void) { return revision>=0; }

int64_t family_d1_read(const char *path, size_t n, unsigned char *out, size_t cap) {
    char url[192];
    if (revision<0 || !n || n>100) return -1;
    snprintf(url,sizeof url,D1 "read/%.*s",(int)n,path);
    return request(url,NULL,0,out,cap);
}

// Discard a stale workspace or ambiguous commit. Never serve its data, or
// retry a user mutation whose response was lost.
void family_d1_check(void) {
    if (revision>=0 && version(D1 "version")!=revision) {
        fputs("D1 revision unavailable or changed; restarting replica.\n",stderr);
        _exit(1);
    }
}
void family_d1_commit(const char *data, size_t n) {
    char url[120];
    snprintf(url,sizeof url,D1 "commit/%lld",revision);
    if (revision<0 || request(url,data,n,NULL,0)!=0) {
        fputs("D1 commit failed; discarding local transaction workspace.\n",stderr);
        _exit(1);
    }
    revision++;
}
