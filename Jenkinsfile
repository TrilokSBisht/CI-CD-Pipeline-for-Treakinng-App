pipeline {
    agent any

    environment {
        AWS_REGION     = 'ap-south-1'
        ECR_REGISTRY   = "${env.AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com"
        BACKEND_REPO   = 'zanskar-gear-backend'
        FRONTEND_REPO  = 'zanskar-gear-frontend'
        ECS_CLUSTER    = 'zanskar-gear-prod'
        ECS_SERVICE    = 'zanskar-gear-backend-svc'
        IMAGE_TAG      = "${env.BUILD_NUMBER}-${env.GIT_COMMIT?.take(7) ?: 'local'}"
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Build & Test Backend (Java / Maven)') {
            steps {
                dir('backend/java-spring') {
                    sh 'mvn -B clean verify'
                }
            }
        }

        stage('Lint & Build Frontend (React / Vite)') {
            steps {
                sh 'npm ci'
                sh 'npm run lint'
                sh 'npm run build'
            }
        }

        stage('Build Docker Images') {
            steps {
                sh "docker build -t ${ECR_REGISTRY}/${BACKEND_REPO}:${IMAGE_TAG} ./backend/java-spring"
                sh "docker build -t ${ECR_REGISTRY}/${FRONTEND_REPO}:${IMAGE_TAG} -f frontend/Dockerfile ."
            }
        }

        stage('Push Images to AWS ECR') {
            when { branch 'main' }
            steps {
                sh "aws ecr get-login-password --region ${AWS_REGION} | docker login --username AWS --password-stdin ${ECR_REGISTRY}"
                sh "docker push ${ECR_REGISTRY}/${BACKEND_REPO}:${IMAGE_TAG}"
                sh "docker push ${ECR_REGISTRY}/${FRONTEND_REPO}:${IMAGE_TAG}"
            }
        }

        stage('Deploy to AWS ECS Fargate') {
            when { branch 'main' }
            steps {
                sh "aws ecs update-service --cluster ${ECS_CLUSTER} --service ${ECS_SERVICE} --force-new-deployment --region ${AWS_REGION}"
            }
        }
    }

    post {
        always {
            cleanWs()
        }
    }
}
