// One blocking HTTP connection per sender. The driver in load.mjs starts the
// server, compiles this program and checks the database after it stops.
#define _GNU_SOURCE
#include <arpa/inet.h>
#include <errno.h>
#include <netinet/tcp.h>
#include <pthread.h>
#include <stdatomic.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <time.h>
#include <unistd.h>

struct request {
    char *text;
    const char *event;
    size_t size;
    double latency;
};
static struct request *requests;
static size_t count;
static atomic_size_t next;
static struct sockaddr_in address;

static void check(int ok, const char *what) {
    if (!ok) {
        perror(what);
        exit(1);
    }
}

static double now(void) {
    struct timespec t;
    check(!clock_gettime(CLOCK_MONOTONIC, &t), "clock");
    return t.tv_sec + t.tv_nsec * 1e-9;
}

// Hematoma sends a short, fixed-length JSON response. Wait for the whole
// acknowledgement before assigning the next error to this connection.
static void receive(int fd, const char *event) {
    char reply[4096];
    size_t used = 0;
    while (used < sizeof reply - 1) {
        ssize_t n = recv(fd, reply + used, sizeof reply - 1 - used, 0);
        check(n > 0, "read response");
        used += n;
        reply[used] = 0;
        char *body = strstr(reply, "\r\n\r\n");
        if (!body) continue;
        char *length = strcasestr(reply, "\r\ncontent-length:");
        if (strncmp(reply, "HTTP/1.1 200 ", 13) || !length) break;
        body += 4;
        size_t bytes = strtoul(length + strlen("\r\ncontent-length:"), NULL, 10);
        if (bytes > used - (body - reply)) continue;
        if (bytes != 41 || strncmp(body, "{\"id\":\"", 7) || strcmp(body + 39, "\"}")) break;
        body[39] = 0;
        if (strspn(body + 7, "0123456789abcdef") == 32 && (!event || strstr(event, body + 7))) return;
        break;
    }
    fprintf(stderr, "Unexpected response: %s\n", reply);
    exit(1);
}

static void *send_errors(void *unused) {
    (void)unused;
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    check(fd >= 0, "socket");
    int yes = 1;
    check(!setsockopt(fd, IPPROTO_TCP, TCP_NODELAY, &yes, sizeof yes), "TCP_NODELAY");
    check(!connect(fd, (struct sockaddr *)&address, sizeof address), "connect");
    for (;;) {
        size_t i = atomic_fetch_add(&next, 1);
        if (i >= count) break;
        struct request *r = requests + i;
        double start = now();
        size_t sent = 0;
        while (sent < r->size) {
            ssize_t n = send(fd, r->text + sent, r->size - sent, 0);
            check(n > 0, "send");
            sent += n;
        }
        receive(fd, r->event);
        r->latency = 1000 * (now() - start);
    }
    close(fd);
    return NULL;
}

static int compare(const void *a, const void *b) {
    double x = ((const struct request *)a)->latency, y = ((const struct request *)b)->latency;
    return (x > y) - (x < y);
}

int main(int argc, char **argv) {
    if (argc != 6) return 2;
    FILE *file = fopen(argv[1], "r");
    check(file != NULL, "open input");
    int senders = atoi(argv[2]);
    address.sin_family = AF_INET;
    address.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    address.sin_port = htons(atoi(argv[3]));
    // Prepare all envelopes before starting the clock.
    char *line = NULL;
    size_t capacity = 0;
    const char *prefix = "{}\n{\"type\":\"event\"}\n";
    while (getline(&line, &capacity, file) > 0) {
        if (count % 1024 == 0) {
            requests = realloc(requests, (count + 1024) * sizeof *requests);
            check(requests != NULL, "allocate requests");
        }
        line[strcspn(line, "\r\n")] = 0;
        struct request *r = requests + count++;
        int n = asprintf(&r->text, "POST /api/%s/envelope/ HTTP/1.1\r\nHost: 127.0.0.1:%s\r\n"
            "X-Sentry-Auth: Sentry sentry_key=%s\r\nContent-Length: %zu\r\n\r\n%s%s\n",
            argv[4], argv[3], argv[5], strlen(prefix) + strlen(line) + 1, prefix, line);
        check(n > 0, "build request");
        r->size = n;
        r->event = !strcmp(argv[4], "0") ? NULL : r->text + n - strlen(line) - 1;
    }
    check(!ferror(file), "read input");
    fclose(file);
    if (!count || senders < 1 || senders > 1024) return 2;

    pthread_t threads[1024];
    clock_t cpu = clock();
    double start = now();
    for (int i = 0; i < senders; i++) {
        errno = pthread_create(&threads[i], NULL, send_errors, NULL);
        check(!errno, "create sender");
    }
    for (int i = 0; i < senders; i++) pthread_join(threads[i], NULL);
    double elapsed = now() - start;
    double client = (clock() - cpu) / (double)CLOCKS_PER_SEC;
    qsort(requests, count, sizeof *requests, compare);
    printf("{\"errors\":%zu,\"perSecond\":%.0f,\"p50ms\":%.3f,\"p99ms\":%.3f,\"clientUs\":%.2f}\n",
           count, count / elapsed, requests[(count - 1) / 2].latency,
           requests[(99 * count - 1) / 100].latency, 1e6 * client / count);
}
