#include <curl/curl.h>
#include <stdint.h>
#include <stdlib.h>
#include <stdio.h>
#include <string.h>
struct sink { unsigned char *data; size_t cap, used; };
static size_t receive(void *src, size_t size, size_t n, void *ptr) {
    struct sink *s = ptr;
    size_t len = size*n;
    if (len > s->cap - s->used) return 0;
    memcpy(s->data+s->used,src,len);
    s->used += len;
    return len;
}

// Private, path-style S3 API. No redirects or user-controlled endpoints.
static int use_binding(void) {
    const char *flag=getenv("BRANCHFOLK_CONTAINER");
    return flag && !strcmp(flag,"1");
}

int32_t family_bucket_configured(void) {
    if (use_binding()) return 1;
    const char *account=getenv("R2_ACCOUNT_ID"), *bucket=getenv("R2_BUCKET");
    const char *user=getenv("R2_ACCESS_KEY_ID"), *secret=getenv("R2_SECRET_ACCESS_KEY");
    if (!account || !bucket || !user || !secret || !*user || !*secret ||
        strlen(account)!=32 || strspn(account,"0123456789abcdef")!=32 ||
        strlen(bucket)<3 || strlen(bucket)>63 ||
        strspn(bucket,"abcdefghijklmnopqrstuvwxyz0123456789-")!=strlen(bucket)) return 0;
    return 1;
}

int64_t family_object(int32_t op, const char *key, size_t n, const char *sha, size_t sn,
                      const char *data, size_t length, unsigned char *out, size_t cap) {
    if (!family_bucket_configured() || n!=64 || sn!=64) return -1;
    const char *account=getenv("R2_ACCOUNT_ID"), *bucket=getenv("R2_BUCKET");
    const char *user=getenv("R2_ACCESS_KEY_ID"), *secret=getenv("R2_SECRET_ACCESS_KEY");
    char url[256], hash[100];
    if (use_binding()) snprintf(url,sizeof url,"http://storage.internal/attachments/%.64s",key);
    else snprintf(url,sizeof url,"https://%s.r2.cloudflarestorage.com/%s/attachments/%.64s",account,bucket,key);
    snprintf(hash,sizeof hash,"x-amz-content-sha256: %.64s",sha);
    CURL *curl=curl_easy_init();
    if (!curl) return -1;
    struct curl_slist *headers=curl_slist_append(NULL,hash);
    struct sink sink={out,cap,0};
    int64_t result=-1;
    long status=0;
#define SET(opt,val) if (curl_easy_setopt(curl,CURLOPT_##opt,val)!=CURLE_OK) goto done
    SET(URL,url);
    if (use_binding()) { SET(PROXY,""); }
    else {
        SET(AWS_SIGV4,"aws:amz:auto:s3");
        SET(USERNAME,user);
        SET(PASSWORD,secret);
        SET(HTTPHEADER,headers);
    }
    SET(WRITEFUNCTION,receive);
    SET(WRITEDATA,&sink);
    SET(CONNECTTIMEOUT,5L);
    SET(TIMEOUT,30L);
    SET(NOSIGNAL,1L);
    if (op==1) {
        SET(CUSTOMREQUEST,"PUT");
        SET(POSTFIELDSIZE,(long)length);
        SET(POSTFIELDS,data);
    } else if (op==2) {
        SET(CUSTOMREQUEST,"DELETE");
    }
    if (curl_easy_perform(curl)==CURLE_OK &&
        curl_easy_getinfo(curl,CURLINFO_RESPONSE_CODE,&status)==CURLE_OK &&
        status>=200 && status<300) result=(int64_t)sink.used;
done:
    curl_slist_free_all(headers);
    curl_easy_cleanup(curl);
    return result;
}
