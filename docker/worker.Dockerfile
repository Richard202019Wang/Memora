FROM eclipse-temurin:21-jre-alpine@sha256:5d7689f47d670aca766b9503a70bccc2d73b4eb9221ae8f714ae958313c4ce70
WORKDIR /app
COPY --chown=65532:65532 memora.jar memora.jar
USER 65532:65532
ENTRYPOINT ["java","-Xms32m","-Xmx128m","-XX:ActiveProcessorCount=1","-Dloader.main=com.memora.batch.BatchWorker","-cp","/app/memora.jar","org.springframework.boot.loader.launch.PropertiesLauncher"]
