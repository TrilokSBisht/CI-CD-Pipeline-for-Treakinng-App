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

### Step 2: Build and test locally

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

### Step 12: Fix the backend health check

The Ingress health check path is `/`, which the backend rejects because it requires login, so the ALB marks backend pods unhealthy. Add this to `k8s/backend/backend-service.yaml` under `metadata`, then commit:

```yaml
  annotations:
    alb.ingress.kubernetes.io/healthcheck-path: /api/health
```

### Step 13: Run the pipeline

1. Update the `environment` block in the `Jenkinsfile` (SonarQube IP, ECR registry, region, cluster, namespace).
2. Update the account ID in the two deployment YAML files.
3. **New Item → Pipeline → Pipeline script from SCM → Git**, add the repo URL, branch `main`, script path `Jenkinsfile`.
4. Click **Build Now**.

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
