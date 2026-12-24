#include <stdint.h>
#include <string.h>
#include <unistd.h>
#ifdef __APPLE__
#include <CommonCrypto/CommonKeyDerivation.h>
#include <Security/SecRandom.h>
#else
#include <openssl/evp.h>
#include <openssl/rand.h>
#endif

// Versioned PBKDF2-HMAC-SHA256; platform implementations, 128-bit salt.
#define PREFIX "pbkdf2-sha256:600000:"
#define OFFSET (sizeof(PREFIX)-1)
#define LENGTH (OFFSET+96)

static int derive(const char *pw, size_t n, const uint8_t *salt, uint8_t *key) {
#ifdef __APPLE__
    return CCKeyDerivationPBKDF(kCCPBKDF2,pw,n,salt,16,kCCPRFHmacAlgSHA256,600000,key,32)==0;
#else
    return PKCS5_PBKDF2_HMAC(pw,(int)n,salt,16,600000,EVP_sha256(),32,key)==1;
#endif
}
static const char hex[]="0123456789abcdef";

int32_t family_password_hash(const char *pw, size_t n, char *out, size_t cap) {
    if (cap<LENGTH || n<12 || n>512) return 0;
    uint8_t buf[48];
#ifdef __APPLE__
    if (SecRandomCopyBytes(kSecRandomDefault,16,buf)!=0) return 0;
#else
    if (RAND_bytes(buf,16)!=1) return 0;
#endif
    if (!derive(pw,n,buf,buf+16)) return 0;
    memcpy(out,PREFIX,OFFSET);
    for (int i=0;i<48;i++) {
        out[OFFSET+i*2]=hex[buf[i]>>4];
        out[OFFSET+i*2+1]=hex[buf[i]&15];
    }
    return LENGTH;
}

int32_t family_password_check(const char *pw, size_t n, const char *hash, size_t len) {
    if (n<12 || n>512 || len!=LENGTH || memcmp(hash,PREFIX,OFFSET)) return 0;
    uint8_t buf[48], key[32];
    for (int i=0;i<48;i++) {
        const char *a=memchr(hex,hash[OFFSET+2*i],16), *b=memchr(hex,hash[OFFSET+2*i+1],16);
        if (!a || !b) return 0;
        buf[i]=((a-hex)<<4)|(b-hex);
    }
    if (!derive(pw,n,buf,key)) return 0;
    volatile unsigned int diff=0;
    for (int i=0;i<32;i++) diff |= key[i]^buf[i+16];
    return diff==0;
}
