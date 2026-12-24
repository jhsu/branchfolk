#include <sqlite3.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <unistd.h>

// Each synchronous request owns a connection until close. No handles or
// borrowed SQLite buffers escape the calling thread.
static _Thread_local sqlite3 *db;
static _Thread_local sqlite3_stmt *stmt;

void fb_sql_done(void) {
    sqlite3_finalize(stmt);
    stmt = NULL;
}

void fb_sql_close(void) {
    fb_sql_done();
    if (db) sqlite3_close(db); // rolls back any uncommitted transaction
    db = NULL;
}

int32_t fb_sql_open(const char *path, size_t len) {
    if (db || !len || memchr(path,0,len)) return 0;
    char *name = strndup(path,len);
    if (!name) return 0;
    int fd = open(name,O_CREAT|O_RDWR|O_NOFOLLOW|O_CLOEXEC,0600);
    if (fd < 0) { free(name); return 0; }
    struct stat before, after;
    char *canonical = realpath(name,NULL);
    free(name);
    int ok = canonical && fstat(fd,&before)==0 && S_ISREG(before.st_mode) &&
        stat(canonical,&after)==0 && before.st_ino==after.st_ino && before.st_dev==after.st_dev;
    close(fd);
    if (!ok) { free(canonical); return 0; }
    int rc = sqlite3_open_v2(canonical,&db,SQLITE_OPEN_READWRITE|SQLITE_OPEN_NOFOLLOW,NULL);
    free(canonical);
    if (rc != SQLITE_OK) { fb_sql_close(); return 0; }
    sqlite3_busy_timeout(db,5000);
    if (sqlite3_exec(db,"PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;",NULL,NULL,NULL) != SQLITE_OK) {
        fb_sql_close(); return 0;
    }
    return 1;
}

int32_t fb_sql_prepare(const char *sql, size_t n, uint64_t count) {
    if (!db || stmt || !n || n>INT32_MAX) return 0;
    if (sqlite3_prepare_v2(db,sql,(int)n,&stmt,NULL)!=SQLITE_OK || !stmt ||
        sqlite3_bind_parameter_count(stmt)!=count) { fb_sql_done(); return 0; }
    return 1;
}

int32_t fb_sql_bind(uint64_t i, const char *v, size_t n) {
    return stmt && sqlite3_bind_text64(stmt,(int)i,n?v:"",n,SQLITE_TRANSIENT,SQLITE_UTF8)==SQLITE_OK;
}

int32_t fb_sql_blob(uint64_t i, const uint8_t *v, size_t n) {
    return stmt && sqlite3_bind_blob64(stmt,(int)i,v,n,SQLITE_TRANSIENT)==SQLITE_OK;
}

// Queries select a single column (often a JSON object). -1 means done.
int64_t fb_sql_next(void) {
    if (!stmt) return -2;
    int rc = sqlite3_step(stmt);
    if (rc == SQLITE_DONE) return -1;
    if (rc != SQLITE_ROW || sqlite3_column_count(stmt)!=1 ||
        sqlite3_column_type(stmt,0)==SQLITE_NULL || (!sqlite3_column_blob(stmt,0) && sqlite3_column_bytes(stmt,0))) return -2;
    return sqlite3_column_bytes(stmt,0);
}

int32_t fb_sql_copy(unsigned char *out, size_t n) {
    if (!stmt || n!=sqlite3_column_bytes(stmt,0)) return 0;
    if (n) memcpy(out,sqlite3_column_blob(stmt,0),n);
    return 1;
}
