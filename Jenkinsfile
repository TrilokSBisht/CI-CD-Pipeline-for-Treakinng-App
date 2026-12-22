pipeline {
    agent { label 'docker-k8s-maven' }
    tools {
        maven 'maven1'
    }
    environment {
        SONAR_IP = '10.0.0.160'
    }
    stages {
        stage ( 'Trivy File Security Scan' ) {
            steps {
                sh 'trivy fs --exit-code 1 --severity HIGH,CRITICAL .'
            }
        }
        stage ( 'Build &' ) {
            steps {
                withCredentials([string(credentialsId: 'sonarqube-token', variable: 'SONAR_TOKEN')]) {
                    sh 'mvn clean verify sonar:sonar \
                        -Dsonar.projectKey=cwvj-devsecops-demo \
                        -Dsonar.host.url="http://${SONAR_IP}:9000" \
                        -Dsonar.token="${SONAR_TOKEN}" \
                        -Dsonar.qualitygate.wait=true'
                }
            }
        }
    }
}