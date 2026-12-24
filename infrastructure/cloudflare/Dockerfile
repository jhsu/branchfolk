ARG MODE=native
# Overridden by the local smoke script only.
FROM scratch AS localemu
FROM --platform=$BUILDPLATFORM ubuntu:24.04 AS emulator
COPY --from=localemu /q.deb /q.deb
RUN dpkg-deb -x /q.deb /
FROM ubuntu:24.04 AS build
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git clang lld libsqlite3-dev libssl-dev libcurl4-openssl-dev
RUN curl -fsSL https://github.com/anomalyco/blood/releases/download/v0.0.22/blood-0.0.22-linux-x86_64.tar.gz -o /blood.tar.gz \
 && echo 'f2189452575967f00d754e8a9c67dc6a915f9d8e8110b65514dcf52547e20b7b  /blood.tar.gz' | sha256sum -c - \
 && mkdir /blood && tar -xzf /blood.tar.gz -C /blood
ENV PATH="/blood:${PATH}" BLOOD_CPU=generic
WORKDIR /src
COPY workspace.blood package.lock ./
COPY database/ database/
COPY shared/ shared/
COPY apps/server/ apps/server/
COPY apps/desktop/ apps/desktop/
FROM build AS compiler-emulated
COPY --from=emulator /usr/bin/qemu-x86_64-static /q
RUN /q -cpu max /blood/blood pkg fetch && /q -cpu max /blood/blood build server.main --dev -o /family-server

FROM build AS compiler-native
RUN blood pkg fetch && blood build server.main --dev -o /family-server

FROM compiler-${MODE} AS compiled
FROM ubuntu:24.04 AS runtime
RUN apt-get update && apt-get install -y --no-install-recommends libsqlite3-0 libssl3t64 libcurl4t64 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=compiled /family-server /family-server
WORKDIR /app
COPY apps/web/ apps/web/
COPY branding/ branding/
USER 10001
ENV FAMILY_REQUIRE_R2=1 BRANCHFOLK_CONTAINER=1 FAMILY_DATA=/tmp/branchfolk PORT=3070
EXPOSE 3070
FROM runtime AS runtime-emulated
COPY --from=emulator /usr/bin/qemu-x86_64-static /q
ENTRYPOINT ["/q","-cpu","max","/family-server"]

FROM runtime AS runtime-native
ENTRYPOINT ["/family-server"]

FROM runtime-${MODE}
