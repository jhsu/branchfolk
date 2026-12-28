// macOS integration test. Only uses a unique synthetic account.
#include "../device.c"
#include <assert.h>
#include <uuid/uuid.h>

#pragma clang diagnostic ignored "-Wdeprecated-declarations"
int main(void) {
    uuid_t id;
    uuid_generate_random(id);
    char origin[80]="https://";
    uuid_unparse_lower(id,origin+8);
    strcat(origin,".invalid");
    char buf[65]={0};
    assert(credential_result(origin,0,buf)==errSecItemNotFound);
    Boolean original=true, allowed=true;
    assert(!SecKeychainGetUserInteractionAllowed(&original));
    assert(!quiet_read(origin,buf) && keychain_status==errSecItemNotFound);
    assert(!SecKeychainGetUserInteractionAllowed(&allowed) && allowed==original);
    assert(!SecKeychainSetUserInteractionAllowed(false));
    for (int i=0;i<2;i++) {
        strcpy(temporary_origin,origin);
        memset(temporary_token,'1'+i,64);
        assert(family_device(origin,strlen(origin),NULL,0,5,NULL,0)==0);
        assert(keychain_step==(i ? KC_UPDATE : KC_ADD));
        assert(!temporary_token[0]);
        assert(!SecKeychainGetUserInteractionAllowed(&allowed) && !allowed);
        assert(!credential_result(origin,0,buf));
        uint8_t fingerprint[32];
        assert(family_device(origin,strlen(origin),NULL,0,7,fingerprint,sizeof fingerprint)==32);
        fingerprint[0]^=1;
        assert(family_transfer_start(origin,strlen(origin),"",0,"",0,3,fingerprint,sizeof fingerprint)==-2);
        assert(!transfer);
        assert(!SecKeychainGetUserInteractionAllowed(&allowed) && !allowed);
        for (int j=0;j<64;j++) assert(buf[j]=='1'+i);
    }
    assert(!SecKeychainSetUserInteractionAllowed(original));
    assert(!credential_result(origin,2,buf));
    assert(credential_result(origin,0,buf)==errSecItemNotFound);
    puts("Keychain retry: add, update, read, interaction restore and delete passed");
}
