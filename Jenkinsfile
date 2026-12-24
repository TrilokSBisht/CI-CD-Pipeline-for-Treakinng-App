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
        AWS_REGION = 'ap-southeast-2'
        EKS_CLUSTER_NAME = 'zgod-cluster'
        K8S_NAMESPACE = 'trilok'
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
        stage('Build Backend Image') {
            steps {
                sh '''
                  docker build --platform linux/amd64 \
                  -f backend/java-spring/Dockerfile \
                  -t "$BACKEND_IMAGE:$BUILD_NUMBER" \
                  -t "$BACKEND_IMAGE:latest" \
                   .
                   '''
            }
        }
        stage('Trivy Backend Image Scan') {
            steps {
                sh 'trivy image --exit-code 1 --severity HIGH,CRITICAL "$BACKEND_IMAGE:$BUILD_NUMBER"'
            }
        }
        stage('Build Frontend Image') {
            steps {
                sh '''
                   docker build --platform linux/amd64 \
                   -f frontend/Dockerfile \
                   -t "$FRONTEND_IMAGE:$BUILD_NUMBER" \
                   -t "$FRONTEND_IMAGE:latest" \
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
        stage('Deploy to Amazon EKS') {
            steps {
                sh '''
                   set -e
 
                   echo "Updating kubeconfig..."
                   aws eks update-kubeconfig \
                   --region "$AWS_REGION" \
                   --name "$EKS_CLUSTER_NAME"

                   echo "Checking EKS cluster..."
                   kubectl get nodes

                   echo "Creating namespace..."
                   kubectl apply -f k8s/namespace.yaml

                   echo "Applying ConfigMap..."
                   kubectl apply -f k8s/config.yaml

                   echo "Checking application Secret..."
                   kubectl get secret zanskar-treaking-gear-secret \
                   -n "$K8S_NAMESPACE"

                   echo "Deploying backend resources..."
                   kubectl apply -f k8s/backend/backend-service.yaml
                   kubectl apply -f k8s/backend/backend-deploy.yaml
                   kubectl apply -f k8s/backend/backend-hpa.yaml
                   kubectl apply -f k8s/backend/backend-pdb.yaml

                   echo "Deploying frontend resources..."
                   kubectl apply -f k8s/frontend/frontend-service.yaml
                   kubectl apply -f k8s/frontend/frontend-deploy.yaml
                   kubectl apply -f k8s/frontend/frontend-hpa.yaml
                   kubectl apply -f k8s/frontend/frontend-pdb.yaml

                   echo "Updating backend image..."
                   kubectl set image deployment/zanskar-backend \
                   zanskar-backend="$BACKEND_IMAGE:$BUILD_NUMBER" \
                   -n "$K8S_NAMESPACE"

                   echo "Updating frontend image..."
                   kubectl set image deployment/zanskar-frontend \
                   zanskar-frontend="$FRONTEND_IMAGE:$BUILD_NUMBER" \
                   -n "$K8S_NAMESPACE"

                   echo "Applying Ingress..."
                   kubectl apply -f k8s/ingress/ingress.yaml
  
                   echo "Waiting for backend rollout..."
                   kubectl rollout status deployment/zanskar-backend \
                   -n "$K8S_NAMESPACE" --timeout=300s

                   echo "Waiting for frontend rollout..."
                   kubectl rollout status deployment/zanskar-frontend \
                   -n "$K8S_NAMESPACE" --timeout=300s

                   echo "Checking application resources..."
                   kubectl get pods -n "$K8S_NAMESPACE" -o wide
                   kubectl get services -n "$K8S_NAMESPACE"
                   kubectl get hpa -n "$K8S_NAMESPACE"
                   kubectl get pdb -n "$K8S_NAMESPACE"

                  echo "Deployment completed successfully!"
                  '''
            }
        }
    }
    post {
       success { echo "Build ${env.BUILD_NUMBER} succeeded" }
       failure { echo "Build ${env.BUILD_NUMBER} failed" }
       always  { echo "Build ${env.BUILD_NUMBER} finished" }
    }
}