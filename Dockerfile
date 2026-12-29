# Expects dist/linux-amd64/hematoma and dist/linux-arm64/hematoma, which the release workflow builds.
FROM alpine:3.24@sha256:f59abe656b692d901e184be3445e084786602108599d2a51d229c0f5a48c71bf AS files
RUN apk add --no-cache ca-certificates && mkdir /data /backups
ARG TARGETARCH
COPY dist/linux-${TARGETARCH}/hematoma /hematoma
RUN chmod 755 /hematoma

FROM scratch
# For alerts over https.
COPY --from=files /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=files --chown=65532:65532 /data /data
# Only for --backups. A new volume takes over whose folder it is.
COPY --from=files --chown=65532:65532 /backups /backups
COPY --from=files /hematoma /hematoma
USER 65532:65532
VOLUME /data
EXPOSE 7718
# Needs HEMATOMA_PASSWORD, or the server refuses to start.
ENTRYPOINT ["/hematoma", "--data", "/data/hematoma.db"]
CMD ["--address", "0.0.0.0"]
