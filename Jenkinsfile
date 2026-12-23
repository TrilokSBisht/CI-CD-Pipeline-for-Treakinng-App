pipeline {
    agent { label 'docker-k8s-maven' }
    tools {
        maven 'maven1'
    }
    environment {
        SONAR_IP = '10.0.0.160'
        ECR_REGISTRY = '427064006710.dkr.ecr.ap-southeast-2.amazonaws.com'
        BACKEND_IMAGE = "${ECR_REGISTRY}/treak-app-backend"
        FRONTEND_IMAGE = "${ECR_REGISTRY}/treak-app-frontend"
    }
    stages {
        stage('Resolve Maven Dependencies') {
            steps {
                sh 'mvn -B -f backend/java-spring/pom.xml dependency:resolve'
            }
        }

        stage('Trivy File Security Scan') {
            steps {
                sh 'trivy fs --exit-code 1 --severity HIGH,CRITICAL .'
            }
        }

        stage('Build, Test (JUnit 5 + JaCoCo) & SonarQube Analysis') {
            steps {
                dir('backend/java-spring') {
                    withCredentials([string(credentialsId: 'sonarqube-token', variable: 'SONAR_TOKEN')]) {
                        sh '''
                            mvn -B clean verify org.sonarsource.scanner.maven:sonar-maven-plugin:5.3.0.6276:sonar \
                            -Dsonar.projectKey=Treak-CI-CD-Pipeline \
                            -Dsonar.host.url="http://${SONAR_IP}:9000" \
                            -Dsonar.token="${SONAR_TOKEN}" \
                            -Dsonar.coverage.jacoco.xmlReportPaths=target/site/jacoco/jacoco.xml \
                            -Dsonar.qualitygate.wait=true
                        '''
                    }
                }
            }
            post {
                always {
                    junit allowEmptyResults: true, testResults: 'backend/java-spring/target/surefire-reports/*.xml'
                    archiveArtifacts allowEmptyArchive: true, artifacts: 'backend/java-spring/target/site/jacoco/**'
                }
            }
        }
        stage ( 'ECR Login' ) {
            steps {
                sh 'aws ecr get-login-password --region ap-southeast-2 | docker login --username AWS --password-stdin $ECR_REGISTRY'
            }
        }
        stage ( 'Build Backend Image' ) {
            steps {
                sh '''
                  docker build --platform linux/amd64 \
                 -f backend/java-spring/Dockerfile \
                 -t "$BACKEND_IMAGE :$APP_VERSION" \
                 -t "$BACKEND_IMAGE :$BUILD_NUMBER" \
                  .
                  '''
            }
        }
        stage('Trivy Backend Image Scan') {
            steps {
                sh 'trivy image --exit-code 1 --severity HIGH,CRITICAL "$BACKEND_IMAGE :$BUILD_NUMBER"'
            }
        }
        stage('Build Frontend Image') {
            steps {
                sh '''
                  docker build --platform linux/amd64 \
                  -f frontend/Dockerfile \
                  -t "$FRONTEND_IMAGE :$APP_VERSION" \
                  -t "$FRONTEND_IMAGE :$BUILD_NUMBER" \
                  .
                '''
            }
        }
        stage('Trivy Frontend Image Scan') {
            steps {
                sh 'trivy image --exit-code 1 --severity HIGH,CRITICAL "$FRONTEND_IMAGE:$BUILD_NUMBER"'
            }
        }
        stage('Push Images to ECR') {
            steps {
                sh '''
                  docker push "$BACKEND_IMAGE:$BUILD_NUMBER"
                  docker push "$BACKEND_IMAGE:latest"
  
                  docker push "$FRONTEND_IMAGE:$BUILD_NUMBER"
                  docker push "$FRONTEND_IMAGE:latest"
                '''
            }
        }
    }
}