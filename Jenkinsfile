pipeline {
    agent { label 'docker-k8s-maven' }
    stages {
        stage ( 'Trivy File Security Scan' ) {
            steps {
                sh 'trivy fs --exit-code 1 --severity HIGH,CRITICAL .'
            }
        }
    }
}