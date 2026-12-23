pipeline {
    agent { label 'docker-k8s-maven' }
    tools {
        maven 'maven1'
    }
    environment {
        SONAR_IP = '10.0.0.160'
        ECR_REGISTRY = '427064006710.dkr.ecr.ap-southeast-2.amazonaws.com'
        IMAGE_REPO = "${ECR_REGISTRY}/treak-app-project"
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
        stage ( 'Build Image' ) {
            steps {
                sh 'docker build --platform linux/amd64 -t "$IMAGE_REPO:$BUILD_NUMBER" -t "$IMAGE_REPO:latest" .'
            }
        }
    }
}