# Zanskar Gear: CI/CD Pipeline to Amazon EKS

A trekking gear e-commerce app, built, scanned and deployed to Amazon EKS with Jenkins.
We started with application code only and added the Dockerfiles, Kubernetes manifests, pipeline and AWS infrastructure.

**Stack:** Java 21 + Spring Boot (API) · React + Vite + Nginx (UI) · PostgreSQL · Maven · Jenkins · SonarQube · Trivy · Docker · Amazon ECR · Amazon EKS · AWS ALB

---

## 1. Workflow

```text
Developer ── git push ──> GitHub
                            │
                            v
              Jenkins Controller ──> Jenkins Agent
                                        │
   1. Resolve Maven dependencies        │
   2. Trivy filesystem scan             │
   3. Build + test + JaCoCo + SonarQube quality gate
   4. ECR login                         │
   5. Build backend image ──> Trivy image scan
   6. Build frontend image ─> Trivy image scan
   7. Push images ──> Amazon ECR
   8. Deploy ──> Amazon EKS
                                        │
User ──> AWS ALB ──┬── /api ──> backend pods (8080) ──> PostgreSQL
                   └── /    ──> frontend pods (Nginx, 80)
```

## 2. Repository structure

```text
├── backend/java-spring/     # Spring Boot API (pom.xml, src, Dockerfile)  -> deployed
├── backend/node-express/    # Node API for local development              -> not deployed
├── frontend/                # React UI, Dockerfile, nginx.conf            -> deployed
├── database/                # Schema, seed data, migrations
├── k8s/
│   ├── eks-clusterconfig.yaml
│   ├── namespace.yaml
│   ├── config.yaml          # ConfigMap
│   ├── secret.yaml          # Placeholder template only, never put real values here
│   ├── backend/             # Deployment, Service, HPA, PDB
│   ├── frontend/            # Deployment, Service, HPA, PDB
│   └── ingress/             # ALB Ingress, TLS notes
├── package.json             # Frontend dependencies (build runs from repo root)
└── Jenkinsfile
```

## 3. Infrastructure

| Server | Purpose | Port |
|---|---|---|
| Jenkins controller (EC2) | Runs Jenkins | 8080 |
| Jenkins agent (EC2), label `docker-k8s-maven` | Builds and deploys | 22 |
| SonarQube (EC2) | Code quality | 9000 |
| EKS `zgod-cluster` | 2 to 4 `c7i-flex.large` nodes in private subnets | |

Region: `ap-southeast-2`. Use Ubuntu 24.04 for the servers. Open ports only to the sources that need them.

---

## 4. Build and deploy, step by step

Replace `<...>` with your own values.

### Step 1: Understand the application

Before writing anything, find out:

- Language, version and build tool (`pom.xml`, `package.json`)
- Port the app listens on and its health endpoint
- Environment variables it needs (`application.yml`, `.env.example`)
- Database it needs

### Step 2: Write the Dockerfiles, then build and test locally

**`backend/java-spring/Dockerfile`**

```dockerfile
FROM eclipse-temurin:21-jre-noble
# Update vulnerable Ubuntu packages
RUN apt-get update && \
    apt-get upgrade -y && \
    rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY backend/java-spring/target/zanskar-gear-backend-1.0.0.jar app.jar
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
```

**`frontend/Dockerfile`**

```dockerfile
# Use Node.js 22 Alpine as the build environment
# Alpine is a lightweight Linux distribution
FROM node:22-alpine AS build
# Set working directory inside the container
WORKDIR /app
# Copy package.json and package-lock.json
# These files contain project dependencies
COPY package*.json ./
# Install dependencies using the lock file
# npm ci provides reproducible installations
RUN npm ci
# Copy the remaining project source files
# Includes src, public, index.html and configuration files
COPY . .
# Build the React application for production
# Generates optimized static files inside /app/dist
RUN npm run build

# Use lightweight Nginx image for production
FROM nginx:alpine
# Upgrade vulnerable Alpine packages
RUN apk upgrade --no-cache
# Remove the default Nginx welcome page
RUN rm -rf /usr/share/nginx/html/*
# Copy custom Nginx configuration
# Configures website routing and API reverse proxy
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
# Copy production build output from Stage 1
# Place the React website files in Nginx's web directory
COPY --from=build /app/dist /usr/share/nginx/html
# Document that Nginx listens on port 80
EXPOSE 80
# Start Nginx in the foreground
# Keeps the container running
CMD ["nginx", "-g", "daemon off;"]
```

**`frontend/nginx.conf`**

```nginx

server {
    listen 80;
    server_name _;

    root /usr/share/nginx/html;
    index index.html;

    location /healthz {
        access_log off;
        return 200 "ok";
        add_header Content-Type text/plain;
    }

    location /api/ {
        proxy_pass http://zanskar-backend-service.trilok.svc.cluster.local:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }

    gzip on;
    gzip_types text/plain text/css application/json application/javascript image/svg+xml;
}
```

Commands:

```bash
git clone https://github.com/TrilokSBisht/CI-CD-Pipeline-for-Treakinng-App.git
cd CI-CD-Pipeline-for-Treakinng-App

# Backend
mvn -B -f backend/java-spring/pom.xml clean verify

# Frontend
npm ci
npm run build

# Images (run from the repo root, after the Maven build)
docker build -f backend/java-spring/Dockerfile -t backend:local .
docker build -f frontend/Dockerfile -t frontend:local .
```

Run the images locally (Maven must be run first, because the backend image copies the JAR):

```bash
docker run -d --name backend -p 8080:8080 \
  -e DB_HOST=<db-host> -e DB_NAME=<db-name> \
  -e DB_USER=<db-user> -e DB_PASSWORD=<db-password> \
  backend:local

# nginx.conf points to the in-cluster backend name, so map it to your machine
docker run -d --name frontend -p 8081:80 \
  --add-host zanskar-backend-service.trilok.svc.cluster.local:host-gateway \
  frontend:local

curl http://localhost:8080/api/health
curl http://localhost:8081/api/products
docker logs backend
docker rm -f backend frontend
```

### Step 3: Jenkins controller

```bash
sudo apt update
sudo apt install -y fontconfig openjdk-21-jdk

sudo mkdir -p /etc/apt/keyrings
sudo wget -O /etc/apt/keyrings/jenkins-keyring.asc \
  https://pkg.jenkins.io/debian-stable/jenkins.io-2026.key
echo "deb [signed-by=/etc/apt/keyrings/jenkins-keyring.asc] https://pkg.jenkins.io/debian-stable binary/" \
  | sudo tee /etc/apt/sources.list.d/jenkins.list > /dev/null

sudo apt update && sudo apt install -y jenkins
sudo systemctl enable --now jenkins
sudo cat /var/lib/jenkins/secrets/initialAdminPassword
```

Open `http://<controller-ip>:8080` and install the suggested plugins.

### Step 4: Jenkins agent

```bash
# On the agent
sudo apt update
sudo apt install -y openjdk-21-jdk unzip
sudo useradd -m -s /bin/bash jenkins

# On the controller
sudo su - jenkins
mkdir -p ~/.ssh
ssh-keygen -t ed25519 -f ~/.ssh/jenkins-agent-key
cat ~/.ssh/jenkins-agent-key.pub

# On the agent: paste that public key
sudo su - jenkins
mkdir -p ~/.ssh && chmod 700 ~/.ssh
vim ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys

# On the controller (as jenkins): test
ssh -i ~/.ssh/jenkins-agent-key jenkins@<agent-private-ip> hostname
```

In Jenkins: **Manage Jenkins → Nodes → New Node**. Remote directory `/home/jenkins`, label `docker-k8s-maven`, launch via SSH with the private key.

### Step 5: Tools on the agent

```bash
# Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker jenkins      # reconnect the agent afterwards

# AWS CLI
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o awscliv2.zip
unzip awscliv2.zip && sudo ./aws/install

# Trivy
sudo apt install -y wget gnupg
wget -qO - https://aquasecurity.github.io/trivy-repo/deb/public.key \
  | gpg --dearmor | sudo tee /usr/share/keyrings/trivy.gpg > /dev/null
echo "deb [signed-by=/usr/share/keyrings/trivy.gpg] https://aquasecurity.github.io/trivy-repo/deb generic main" \
  | sudo tee /etc/apt/sources.list.d/trivy.list
sudo apt update && sudo apt install -y trivy

# kubectl
curl -LO "https://dl.k8s.io/release/$(curl -Ls https://dl.k8s.io/release/stable-1.37.txt)/bin/linux/amd64/kubectl"
sudo install -m 0755 kubectl /usr/local/bin/kubectl

# eksctl
curl -sL "https://github.com/eksctl-io/eksctl/releases/latest/download/eksctl_Linux_amd64.tar.gz" | tar xz -C /tmp
sudo mv /tmp/eksctl /usr/local/bin/

# Helm
curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash
```

### Step 6: SonarQube server

```bash
sudo apt update
sudo apt install -y openjdk-21-jre postgresql postgresql-contrib unzip

sudo -u postgres psql -c "CREATE ROLE sonar WITH LOGIN ENCRYPTED PASSWORD '<sonar-db-password>';"
sudo -u postgres psql -c "CREATE DATABASE sonarqube OWNER sonar;"

printf 'vm.max_map_count=524288\nfs.file-max=131072\n' | sudo tee /etc/sysctl.d/99-sonarqube.conf
sudo sysctl --system

sudo useradd -m -d /opt/sonarqube -s /bin/bash sonar
cd /tmp
curl -L -o sonarqube.zip https://binaries.sonarsource.com/Distribution/sonarqube/sonarqube-25.11.0.114957.zip
unzip sonarqube.zip
sudo mv sonarqube-25.11.0.114957 /opt/sonarqube-current
sudo chown -R sonar:sonar /opt/sonarqube-current
```

Add to `/opt/sonarqube-current/conf/sonar.properties`:

```properties
sonar.jdbc.username=sonar
sonar.jdbc.password=<sonar-db-password>
sonar.jdbc.url=jdbc:postgresql://localhost:5432/sonarqube
```

Create `/etc/systemd/system/sonarqube.service`:

```ini
[Unit]
Description=SonarQube
After=network.target postgresql.service

[Service]
Type=forking
User=sonar
Group=sonar
ExecStart=/opt/sonarqube-current/bin/linux-x86-64/sonar.sh start
ExecStop=/opt/sonarqube-current/bin/linux-x86-64/sonar.sh stop
Restart=on-failure
LimitNOFILE=131072
LimitNPROC=8192

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now sonarqube
```

Open `http://<sonarqube-ip>:9000`, then:

1. Create project `Treak-CI-CD-Pipeline`.
2. Generate a token.
3. Add a webhook `http://<controller-ip>:8080/sonarqube-webhook/` (the quality gate wait in this pipeline polls, so this is optional).

### Step 7: Jenkins configuration

| Item | Where | Value |
|---|---|---|
| Plugins | Manage Jenkins → Plugins | Pipeline, Git, SSH Build Agents, JUnit, Credentials Binding |
| Maven tool | Manage Jenkins → Tools | name `maven1` |
| Sonar token | Manage Jenkins → Credentials | Secret text, ID `sonarqube-token` |

### Step 8: AWS IAM and ECR

```bash
aws ecr create-repository --repository-name treak-app-backend  --region ap-southeast-2
aws ecr create-repository --repository-name treak-app-frontend --region ap-southeast-2
```

Attach an IAM role to the agent EC2 instance (no access keys) with:

- `AmazonEC2ContainerRegistryPowerUser`
- An inline policy allowing `eks:DescribeCluster` on the cluster

### Step 9: Create the EKS cluster

Run this with admin credentials, not the agent's limited role. Put your own VPC and subnet IDs in `k8s/eks-clusterconfig.yaml` first. Private subnets need a NAT gateway.

```bash
# Tag subnets so the load balancer can find them
aws ec2 create-tags --resources <public-subnet-ids>  --tags Key=kubernetes.io/role/elb,Value=1
aws ec2 create-tags --resources <private-subnet-ids> --tags Key=kubernetes.io/role/internal-elb,Value=1

eksctl create cluster -f k8s/eks-clusterconfig.yaml
aws eks update-kubeconfig --region ap-southeast-2 --name zgod-cluster
kubectl get nodes

# Needed by the HPA. Skip if it is already listed.
kubectl get deployment metrics-server -n kube-system \
  || eksctl create addon --cluster zgod-cluster --region ap-southeast-2 --name metrics-server
```

Give the Jenkins agent role access to the cluster:

```bash
aws eks create-access-entry --cluster-name zgod-cluster --region ap-southeast-2 \
  --principal-arn arn:aws:iam::<account-id>:role/<agent-role>

aws eks associate-access-policy --cluster-name zgod-cluster --region ap-southeast-2 \
  --principal-arn arn:aws:iam::<account-id>:role/<agent-role> \
  --policy-arn arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy \
  --access-scope type=cluster
```

Cluster admin keeps a lab simple. Use narrower RBAC in production.

### Step 10: AWS Load Balancer Controller

The Ingress does nothing without this.

```bash
curl -o iam_policy.json https://raw.githubusercontent.com/kubernetes-sigs/aws-load-balancer-controller/v3.6.3/docs/install/iam_policy.json

aws iam create-policy --policy-name AWSLoadBalancerControllerIAMPolicy \
  --policy-document file://iam_policy.json

eksctl create iamserviceaccount --cluster zgod-cluster --region ap-southeast-2 \
  --namespace kube-system --name aws-load-balancer-controller \
  --attach-policy-arn arn:aws:iam::<account-id>:policy/AWSLoadBalancerControllerIAMPolicy \
  --override-existing-serviceaccounts --approve

helm repo add eks https://aws.github.io/eks-charts && helm repo update eks
helm install aws-load-balancer-controller eks/aws-load-balancer-controller -n kube-system \
  --set clusterName=zgod-cluster \
  --set region=ap-southeast-2 \
  --set vpcId=<vpc-id> \
  --set serviceAccount.create=false \
  --set serviceAccount.name=aws-load-balancer-controller

kubectl get deployment -n kube-system aws-load-balancer-controller
```

### Step 11: Database and Secret

Create a PostgreSQL database (RDS, Neon, etc.) that the cluster can reach and that accepts SSL. Flyway creates the tables when the backend starts.

```bash
kubectl apply -f k8s/namespace.yaml

kubectl create secret generic zanskar-treaking-gear-secret -n trilok \
  --from-literal=DB_HOST='<db-host>' \
  --from-literal=DB_NAME='<db-name>' \
  --from-literal=DB_USER='<db-user>' \
  --from-literal=DB_PASSWORD='<db-password>'
```

Optional keys: `DB_PORT`, `CORS_ALLOWED_ORIGINS`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `AWS_S3_BUCKET`.

> The key names must match `application.yml`. `k8s/secret.yaml` uses `DB_USERNAME` and has no `DB_HOST`, so do not apply it as it is.

### Step 12: Kubernetes manifests

The cluster config is used in Step 9, and the namespace in Step 11.

**`k8s/eks-clusterconfig.yaml`**

```yaml
apiVersion: eksctl.io/v1alpha5
kind: ClusterConfig

metadata:
  name: zgod-cluster
  region: ap-southeast-2
  version: "1.37"

vpc:
  id: "vpc-010235b3a07c90b3b"
  subnets:
    public:
      ap-southeast-2a:
        id: "subnet-0edee41d26760ec0e"
      ap-southeast-2b:
        id: "subnet-06323822ddfb6d810"
    private:
      ap-southeast-2a:
        id: "subnet-08183b6e7499c6e39"
      ap-southeast-2b:
        id: "subnet-06179c72f5072cae2"

iam:
  withOIDC: true

managedNodeGroups:
  - name: zgod-worker-nodes
    instanceType: c7i-flex.large
    desiredCapacity: 2
    minSize: 2
    maxSize: 4
    privateNetworking: true
    volumeSize: 30

    labels:
      role: application

    tags:
      Project: Zanskar-Treaking-gear
      Environment: Dev
```

**`k8s/namespace.yaml`**

```yaml
apiVersion: v1
kind: Namespace

metadata:
  name: trilok
  labels:
    app: Zanskar-Treaking-gear
    environment: production
    project: Zanskar-Treaking-gear
  annotations:
    description: "Namespace for Treak e-commerce application"
```

**`k8s/config.yaml`**

```yaml
apiVersion: v1
kind: ConfigMap

metadata:
  name: zanskar-config
  namespace: trilok

data:
  # Backend configuration
  SPRING_PROFILES_ACTIVE: "production"
  SERVER_PORT: "8080"

  # Frontend configuration
  NODE_ENV: "production"

  # Application configuration
  APP_NAME: "Zanskar-Treaking-gear"
```

#### Backend

**`k8s/backend/backend-deploy.yaml`**

```yaml
apiVersion: apps/v1
kind: Deployment

metadata:
  name: zanskar-backend
  namespace: trilok
  labels:
    app: zanskar-backend

spec:
  replicas: 2

  selector:
    matchLabels:
      app: zanskar-backend

  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0

  template:
    metadata:
      labels:
        app: zanskar-backend

    spec:
      containers:
        - name: zanskar-backend
          image: 427064006710.dkr.ecr.ap-southeast-2.amazonaws.com/treak-app-backend:latest

          ports:
            - name: http
              containerPort: 8080
              protocol: TCP

          envFrom:
            - configMapRef:
                name: zanskar-config
            - secretRef:
                name: zanskar-treaking-gear-secret

          resources:
            requests:
              cpu: "250m"
              memory: "512Mi"
            limits:
              cpu: "1000m"
              memory: "1Gi"

          startupProbe:
            httpGet:
              path: /actuator/health
              port: http
            failureThreshold: 30
            periodSeconds: 10

          readinessProbe:
            httpGet:
              path: /actuator/health/readiness
              port: http
            periodSeconds: 5

          livenessProbe:
            httpGet:
              path: /actuator/health/liveness
              port: http
            periodSeconds: 10
```

> The `annotations` block below is a fix that must also be added to the repo file. Without it the ALB checks `/`, which the backend protects with login, and marks the pods unhealthy.

**`k8s/backend/backend-service.yaml`**

```yaml

apiVersion: v1
kind: Service

metadata:
  name: zanskar-backend-service
  namespace: trilok
  labels:
    app: zanskar-backend
  annotations:
    alb.ingress.kubernetes.io/healthcheck-path: /api/health

spec:
  type: ClusterIP

  selector:
    app: zanskar-backend

  ports:
    - name: http
      protocol: TCP
      port: 8080
      targetPort: 8080
```

**`k8s/backend/backend-hpa.yaml`**

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler

metadata:
  name: zanskar-backend-hpa
  namespace: trilok

spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: zanskar-backend

  minReplicas: 2
  maxReplicas: 5

  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70

    - type: Resource
      resource:
        name: memory
        target:
          type: Utilization
          averageUtilization: 80

  behavior:
    scaleUp:
      stabilizationWindowSeconds: 30
      policies:
        - type: Pods
          value: 2
          periodSeconds: 60

    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
        - type: Pods
          value: 1
          periodSeconds: 60
```

**`k8s/backend/backend-pdb.yaml`**

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget

metadata:
  name: zanskar-backend-pdb
  namespace: trilok

spec:
  minAvailable: 1

  selector:
    matchLabels:
      app: zanskar-backend
```

#### Frontend

**`k8s/frontend/frontend-deploy.yaml`**

```yaml

apiVersion: apps/v1
kind: Deployment

metadata:
  name: zanskar-frontend
  namespace: trilok
  labels:
    app: zanskar-frontend

spec:
  replicas: 2

  selector:
    matchLabels:
      app: zanskar-frontend

  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 1
      maxUnavailable: 0

  template:
    metadata:
      labels:
        app: zanskar-frontend

    spec:
      containers:
        - name: zanskar-frontend
          image: 427064006710.dkr.ecr.ap-southeast-2.amazonaws.com/treak-app-frontend:latest

          ports:
            - name: http
              containerPort: 80
              protocol: TCP

          resources:
            requests:
              cpu: "100m"
              memory: "128Mi"
            limits:
              cpu: "500m"
              memory: "512Mi"

          readinessProbe:
            httpGet:
              path: /
              port: http
            initialDelaySeconds: 5
            periodSeconds: 5

          livenessProbe:
            httpGet:
              path: /
              port: http
            initialDelaySeconds: 15
            periodSeconds: 10
```

**`k8s/frontend/frontend-service.yaml`**

```yaml

apiVersion: v1
kind: Service

metadata:
  name: zanskar-frontend-service
  namespace: trilok
  labels:
    app: zanskar-frontend

spec:
  type: ClusterIP

  selector:
    app: zanskar-frontend

  ports:
    - name: http
      protocol: TCP
      port: 80
      targetPort: 80
```

**`k8s/frontend/frontend-hpa.yaml`**

```yaml

apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler

metadata:
  name: zanskar-frontend-hpa
  namespace: trilok

spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: zanskar-frontend

  minReplicas: 2
  maxReplicas: 5

  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70

    - type: Resource
      resource:
        name: memory
        target:
          type: Utilization
          averageUtilization: 80

  behavior:
    scaleUp:
      stabilizationWindowSeconds: 30
      policies:
        - type: Pods
          value: 2
          periodSeconds: 60

    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
        - type: Pods
          value: 1
          periodSeconds: 60
```

**`k8s/frontend/frontend-pdb.yaml`**

```yaml

apiVersion: policy/v1
kind: PodDisruptionBudget

metadata:
  name: zanskar-frontend-pdb
  namespace: trilok

spec:
  minAvailable: 1

  selector:
    matchLabels:
      app: zanskar-frontend
```

#### Ingress

**`k8s/ingress/ingress.yaml`**

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress

metadata:
  name: zanskar-ingress
  namespace: trilok
  annotations:
    alb.ingress.kubernetes.io/scheme: internet-facing
    alb.ingress.kubernetes.io/target-type: ip
    alb.ingress.kubernetes.io/healthcheck-path: /

spec:
  ingressClassName: alb

  rules:
    - http:
        paths:
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: zanskar-backend-service
                port:
                  number: 8080

          - path: /
            pathType: Prefix
            backend:
              service:
                name: zanskar-frontend-service
                port:
                  number: 80
```

#### Deploy by hand (first test, before Jenkins)

Push the images first, because the deployments pull them from ECR.

```bash
REG=<account-id>.dkr.ecr.ap-southeast-2.amazonaws.com
aws ecr get-login-password --region ap-southeast-2 | docker login --username AWS --password-stdin $REG

docker tag backend:local  $REG/treak-app-backend:latest
docker tag frontend:local $REG/treak-app-frontend:latest
docker push $REG/treak-app-backend:latest
docker push $REG/treak-app-frontend:latest

kubectl apply -f k8s/namespace.yaml
kubectl apply -f k8s/config.yaml
kubectl apply -f k8s/backend/
kubectl apply -f k8s/frontend/
kubectl apply -f k8s/ingress/ingress.yaml

kubectl rollout status deployment/zanskar-backend  -n trilok
kubectl rollout status deployment/zanskar-frontend -n trilok
kubectl get pods,svc,ingress -n trilok
```

### Step 13: Jenkinsfile and pipeline run

1. Update the `environment` block in the `Jenkinsfile` (SonarQube IP, ECR registry, region, cluster, namespace).
2. Update the account ID in the two deployment YAML files.

   Then commit and push your changes:

```bash
git add Jenkinsfile k8s/backend k8s/frontend
git commit -m "Update pipeline and manifests"
git push origin main
```

3. **New Item → Pipeline → Pipeline script from SCM → Git**, add the repo URL, branch `main`, script path `Jenkinsfile`.
4. Click **Build Now**.

**`Jenkinsfile`**

```groovy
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

            echo "Checking required Kubernetes Secret..."
            kubectl get secret zanskar-treaking-gear-secret \
                -n "$K8S_NAMESPACE"

            echo "Applying ConfigMap..."
            kubectl apply -f k8s/config.yaml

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
```

What each stage does:

| Stage | Main command | Fails when |
|---|---|---|
| Dependencies | `mvn dependency:resolve` | A dependency cannot be downloaded |
| FS scan | `trivy fs --severity HIGH,CRITICAL` | A vulnerability or secret is found |
| Build and analyse | `mvn clean verify ...sonar` | Tests fail, line coverage is below 60%, or the quality gate fails |
| Image build | `docker build` | The Dockerfile has an error |
| Image scan | `trivy image` | HIGH or CRITICAL vulnerability |
| Push | `docker push` | ECR login or permission problem |
| Deploy | `kubectl apply`, `set image`, `rollout status` | Pods are not ready within 300s |

Images are tagged with the Jenkins `BUILD_NUMBER` and `latest`.

### Step 14: Verify

```bash
kubectl get pods,svc,hpa,pdb,ingress -n trilok
curl http://<alb-dns-name>/api/health
curl http://<alb-dns-name>/api/products
```

Open `http://<alb-dns-name>` in a browser.

---

## 5. Kubernetes objects used

| Object | Why |
|---|---|
| Namespace `trilok` | Keeps app resources together |
| ConfigMap / Secret | Settings and credentials outside the image |
| Deployment | 2 replicas, rolling update with no unavailable pods |
| Service (ClusterIP) | Internal access to pods |
| HPA | 2 to 5 pods on CPU 70% or memory 80% |
| PDB | Keeps at least 1 pod during node maintenance |
| Ingress | One internet-facing ALB, path based routing |

## 6. Troubleshooting

```bash
kubectl describe pod <pod> -n trilok
kubectl logs <pod> -n trilok --previous
kubectl get events -n trilok --sort-by=.lastTimestamp
kubectl describe ingress zanskar-ingress -n trilok
kubectl logs -n kube-system deployment/aws-load-balancer-controller
kubectl rollout undo deployment/zanskar-backend -n trilok
```

| Problem | Check |
|---|---|
| `ImagePullBackOff` | Image name, tag, account ID, node ECR permission |
| `CrashLoopBackOff` | Secret key names, database reachability and SSL |
| `Pending` pod | Node CPU and memory |
| Ingress has no address | Load balancer controller and subnet tags |
| `permission denied` on Docker | `jenkins` user in `docker` group, reconnect agent |
| `Unauthorized` from kubectl | EKS access entry for the agent role |

## 7. Deploying a new application

1. Do Step 1 and get it running locally.
2. Write a Dockerfile for each service.
3. Copy `k8s/`, then change names, namespace, images, ports, health paths and resources.
4. Change Secret and ConfigMap keys to what the new app reads.
5. Copy the `Jenkinsfile`, then change the `environment` block and build commands (Maven, npm, pip).
6. Create the ECR repositories and SonarQube project.
7. Reuse the Jenkins servers and EKS cluster, then run the pipeline.

## 8. Current limitations and next steps

- The deployed Java API covers health, categories, products, reviews and coupons. Cart, orders, account and admin screens call routes that exist only in the Node API, so they do not work on EKS yet.
- HTTP only. Add an ACM certificate and HTTPS annotations to the Ingress.
- Jenkins deploys directly. GitOps with Argo CD is a good next step.
- Remove committed build files (`target/`, `kubectl`, `kubectl.sha256`) from Git.

## 9. Clean up (to stop AWS charges)

```bash
kubectl delete ingress zanskar-ingress -n trilok    # removes the ALB first
eksctl delete cluster -f k8s/eks-clusterconfig.yaml
```

Also delete the database, ECR repositories, EC2 instances and NAT gateway.

---

*Learning reference: [Jenkins Basics to Production, Project 01](https://github.com/CloudWithVarJosh/Jenkins-Basics-To-Production) by CloudWithVarJosh.*
