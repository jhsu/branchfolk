#import <AppKit/AppKit.h>

// The development launcher execs a binary outside the bundle. Set its Dock
// icon after the first window opens, including for direct CLI launches.
void family_dock_icon(void) {
    @autoreleasepool {
        if (!NSApp || ![NSThread isMainThread]) return;
        NSImage *icon = [[NSImage alloc] initWithContentsOfFile:@"branding/family-blood.icns"];
        if (icon) [NSApp setApplicationIconImage:icon];
#if !__has_feature(objc_arc)
        [icon release];
#endif
    }
}

uint64_t family_choose_media(char *out, size_t cap) {
    @autoreleasepool {
        NSOpenPanel *panel = [NSOpenPanel openPanel];
        panel.title = @"Attach media";
        panel.prompt = @"Attach";
        panel.message = @"Choose a photo, audio, video, PDF or text file up to 8 MiB.";
        panel.canChooseDirectories = NO;
        panel.allowsMultipleSelection = NO;
        if ([panel runModal] != NSModalResponseOK) return 0;
        const char *path = panel.URL.fileSystemRepresentation;
        if (!path || strlen(path) > cap) return 0;
        memcpy(out, path, strlen(path));
        return strlen(path);
    }
}
