#define _GNU_SOURCE
#include <curl/curl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// Only the backend talks to these endpoints. Never follow redirects with
// credentials, log a token, or return provider responses to the browser.
#define GOOGLE_TOKEN "https://oauth2.googleapis.com/token"
#define GOOGLE_USERINFO "https://openidconnect.googleapis.com/v1/userinfo"
struct response { char *bytes; size_t cap, used; };
static size_t collect(void *src, size_t size, size_t count, void *ptr) {
    struct response *r = ptr;
    size_t n = size * count;
    if (n > r->cap - r->used) return 0;
    memcpy(r->bytes + r->used, src, n);
    r->used += n;
    return n;
}

int32_t family_google_request(int32_t info, const char *value, size_t n,
        const char *redirect, size_t rn, const char *verifier, size_t vn,
        char *out, size_t cap) {
    const char *id=getenv("GOOGLE_CLIENT_ID"), *secret=getenv("GOOGLE_CLIENT_SECRET");
    if (!id || !secret || n==0 || n>4096 || rn>512 || vn>128) return 0;
    CURL *c=curl_easy_init();
    if (!c) return 0;
    struct response r={out,cap,0};
    struct curl_slist *headers=NULL;
    char *form=NULL, *escaped[5]={0};
    int32_t result=0;
    long status=0;
#define SET(opt,val) if (curl_easy_setopt(c,CURLOPT_##opt,val)!=CURLE_OK) goto done
    SET(URL,info ? GOOGLE_USERINFO : GOOGLE_TOKEN);
    SET(NOSIGNAL,1L);
    SET(CONNECTTIMEOUT,4L);
    SET(TIMEOUT,10L);
    SET(WRITEFUNCTION,collect);
    SET(WRITEDATA,&r);
    if (info) {
        char auth[4150];
        for (size_t i=0;i<n;i++) if (value[i]<=32 || value[i]>=127) goto done;
        snprintf(auth,sizeof auth,"Authorization: Bearer %.*s",(int)n,value);
        headers=curl_slist_append(NULL,auth);
        if (!headers) goto done;
        SET(HTTPHEADER,headers);
    } else {
        escaped[0]=curl_easy_escape(c,id,0);
        escaped[1]=curl_easy_escape(c,secret,0);
        escaped[2]=curl_easy_escape(c,value,(int)n);
        escaped[3]=curl_easy_escape(c,redirect,(int)rn);
        escaped[4]=curl_easy_escape(c,verifier,(int)vn);
        for(int i=0;i<5;i++) if(!escaped[i]) goto done;
        if(asprintf(&form,"grant_type=authorization_code&client_id=%s&client_secret=%s&code=%s&redirect_uri=%s&code_verifier=%s",
            escaped[0],escaped[1],escaped[2],escaped[3],escaped[4])<0) goto done;
        SET(POSTFIELDS,form);
    }
    if(curl_easy_perform(c)==CURLE_OK && curl_easy_getinfo(c,CURLINFO_RESPONSE_CODE,&status)==CURLE_OK && status==200)
        result=(int32_t)r.used;
done:
    for(int i=0;i<5;i++) curl_free(escaped[i]);
    free(form);
    curl_slist_free_all(headers);
    curl_easy_cleanup(c);
    return result;
}
