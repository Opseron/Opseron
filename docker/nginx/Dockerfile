FROM nginx:1.27-alpine

# Remove default config
RUN rm /etc/nginx/conf.d/default.conf

# Create snippets directory
RUN mkdir -p /etc/nginx/snippets

# Copy main config and subdomain server blocks
COPY docker/nginx/nginx.conf          /etc/nginx/nginx.conf
COPY docker/nginx/subdomain-proxy.conf /etc/nginx/conf.d/subdomains.conf

# Copy reusable location snippets
COPY docker/nginx/snippets/           /etc/nginx/snippets/

EXPOSE 80 443
