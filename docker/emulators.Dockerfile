# Local stand-in for Firebase: the sign-in and database emulators. The rules tests run
# against it, and it lets you try comments without touching the real Firebase project.
FROM node:24-slim

# The Firestore emulator is a Java program.
COPY --from=eclipse-temurin:21-jre /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk
ENV PATH="${JAVA_HOME}/bin:${PATH}"

# The Firebase CLI, which runs the emulators. It downloads the Firestore emulator the
# first time it is needed; compose.yaml keeps that download in a volume.
RUN npm install --global firebase-tools@15.37.0

WORKDIR /app
