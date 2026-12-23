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