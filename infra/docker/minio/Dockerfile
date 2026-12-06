FROM golang:1.27-bookworm AS build
RUN CGO_ENABLED=0 go install github.com/minio/minio@RELEASE.2025-09-07T16-13-09Z
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /go/bin/minio /usr/local/bin/minio
WORKDIR /data
ENTRYPOINT ["/usr/local/bin/minio"]
