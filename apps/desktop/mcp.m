#import <AppKit/AppKit.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <sys/stat.h>
#include <sys/file.h>
#include <unistd.h>
#include <libproc.h>

static BOOL executable(pid_t pid, NSString *expected) {
    char path[PROC_PIDPATHINFO_MAXSIZE];
    return proc_pidpath(pid, path, sizeof(path)) > 0 &&
        [expected.stringByResolvingSymlinksInPath isEqualToString:@(path)];
}

// A session inherits the accepted socket as stdin/stdout. End it when the
// window process exits, even if the client is idle or the app crashes.
uint64_t family_mcp_line(char *out, size_t capacity) {
    static dispatch_source_t parent;
    if (!parent) {
        pid_t pid = getppid();
        if (pid == 1 || !executable(pid, NSBundle.mainBundle.executablePath)) return 0;
        parent = dispatch_source_create(DISPATCH_SOURCE_TYPE_PROC, pid, DISPATCH_PROC_EXIT,
                                        dispatch_get_global_queue(QOS_CLASS_DEFAULT, 0));
        if (!parent) return 0;
        dispatch_source_set_event_handler(parent, ^{ _exit(0); });
        dispatch_resume(parent);
        if (getppid() != pid) return 0;
    }
    if (!fgets(out, (int)capacity, stdin)) return 0;
    size_t len = strlen(out);
    return len && out[len-1] == '\n' && getppid() != 1 ? len : 0;
}

static void approve(int fd) {
    uid_t uid;
    gid_t gid;
    if (getpeereid(fd, &uid, &gid) || uid != geteuid()) return;
    pid_t pid = 0;
    socklen_t size = sizeof(pid);
    if (getsockopt(fd, SOL_LOCAL, LOCAL_PEERPID, &pid, &size)) return;
    NSString *folder = NSBundle.mainBundle.executablePath.stringByDeletingLastPathComponent;
    if (!executable(pid, [folder stringByAppendingPathComponent:@"branchfolk-mcp"])) return;
    NSAlert *alert = [NSAlert new];
    alert.messageText = @"Allow MCP access to local trees?";
    alert.informativeText = [NSString stringWithFormat:
        @"A local process (PID %d) wants access to all unlinked trees on this Mac. "
        @"Its AI provider may receive family information. Only allow a connection you started. "
        @"Access ends when the client disconnects or you quit Branchfolk.", pid];
    [alert addButtonWithTitle:@"Deny"];
    [alert addButtonWithTitle:@"Allow Read Only"];
    [alert addButtonWithTitle:@"Allow Profile Edits"];
    [NSApp activateIgnoringOtherApps:YES];
    NSModalResponse choice = [alert runModal];
#if !__has_feature(objc_arc)
    [alert release];
#endif
    if (choice != NSAlertSecondButtonReturn && choice != NSAlertThirdButtonReturn) return;
    NSFileHandle *channel = [[NSFileHandle alloc] initWithFileDescriptor:fd closeOnDealloc:NO];
    NSTask *worker = [NSTask new];
    worker.executableURL = NSBundle.mainBundle.executableURL;
    worker.arguments = @[choice == NSAlertThirdButtonReturn ? @"--mcp-edit" : @"--mcp-read"];
    worker.standardInput = channel;
    worker.standardOutput = channel;
    if (![worker launchAndReturnError:NULL]) NSLog(@"Could not start Branchfolk MCP session");
#if !__has_feature(objc_arc)
    [worker release];
    [channel release];
#endif
}

static dispatch_source_t listener;

BOOL family_mcp_available(void) {
    return listener != nil;
}

// Lock the library directory for the listener lifetime. Only the first
// instance can reclaim a stale socket left by a previous launch.
void family_mcp_start(const char *bytes, size_t length) {
    @autoreleasepool {
        if (listener) return;
        NSString *root = [[NSString alloc] initWithBytes:bytes length:length encoding:NSUTF8StringEncoding];
#if !__has_feature(objc_arc)
        [root autorelease];
#endif
        struct sockaddr_un address = {.sun_family = AF_UNIX};
        if (!root || strlcpy(address.sun_path, [root stringByAppendingPathComponent:@"mcp.sock"].fileSystemRepresentation,
                            sizeof(address.sun_path)) >= sizeof(address.sun_path)) {
            NSLog(@"Branchfolk MCP socket path is too long");
            return;
        }
        int lock = open(root.fileSystemRepresentation, O_RDONLY | O_DIRECTORY | O_CLOEXEC);
        if (lock < 0) return;
        if (flock(lock, LOCK_EX | LOCK_NB)) { close(lock); return; }
        int server = socket(AF_UNIX, SOCK_STREAM, 0);
        struct stat old;
        if (!lstat(address.sun_path, &old) && S_ISSOCK(old.st_mode) && old.st_uid == geteuid())
            unlink(address.sun_path);
        if (server < 0 || fcntl(server, F_SETFD, FD_CLOEXEC) || fcntl(server, F_SETFL, O_NONBLOCK) ||
            bind(server, (struct sockaddr *)&address, sizeof(address)) ||
            chmod(address.sun_path, 0600) || listen(server, 4)) {
            NSLog(@"Could not listen for Branchfolk MCP connections: %s", strerror(errno));
            if (server >= 0) close(server);
            close(lock);
            return;
        }
        listener = dispatch_source_create(DISPATCH_SOURCE_TYPE_READ, server, 0, dispatch_get_main_queue());
        dispatch_source_set_event_handler(listener, ^{
            @autoreleasepool {
                int fd = accept(server, NULL, NULL);
                if (fd < 0) return;
                if (!fcntl(fd, F_SETFD, FD_CLOEXEC) && !fcntl(fd, F_SETFL, 0)) approve(fd);
                close(fd);
            }
        });
        dispatch_resume(listener);
    }
}
