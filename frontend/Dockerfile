# Serve the static frontend and proxy /api to the backend.
FROM nginx:1.27-alpine

# Address of the FastAPI backend; override it per environment.
ENV BACKEND_URL=http://bankops-backend:8000

COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY index.html /usr/share/nginx/html/
COPY css/ /usr/share/nginx/html/css/
COPY js/ /usr/share/nginx/html/js/
COPY assets/ /usr/share/nginx/html/assets/

EXPOSE 80
