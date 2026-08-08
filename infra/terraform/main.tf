terraform {
  required_version = ">= 1.5"

  required_providers {
    oci = {
      source  = "oracle/oci"
      version = "~> 5.0"
    }
  }

  # Store state in Oracle Object Storage (or use local for now)
  # backend "s3" {
  #   endpoint                    = "https://<namespace>.compat.objectstorage.<region>.oraclecloud.com"
  #   bucket                      = "opseron-tf-state"
  #   key                         = "production/terraform.tfstate"
  #   region                      = "us-east-1"
  #   skip_credentials_validation = true
  #   skip_metadata_api_check     = true
  #   skip_region_validation      = true
  #   force_path_style            = true
  # }
}

provider "oci" {
  tenancy_ocid     = var.tenancy_ocid
  user_ocid        = var.user_ocid
  fingerprint      = var.fingerprint
  private_key_path = var.private_key_path
  region           = var.region  # af-casablanca-1
}

# ── Compartment ───────────────────────────────────────────────────────────────

resource "oci_identity_compartment" "opseron" {
  compartment_id = var.tenancy_ocid
  name           = "${var.project_name}-${var.environment}"
  description    = "Opseron SaaS Platform — ${var.environment}"
  enable_delete  = true
}

# ── VCN (Virtual Cloud Network) ───────────────────────────────────────────────

resource "oci_core_vcn" "main" {
  compartment_id = oci_identity_compartment.opseron.id
  cidr_block     = "10.0.0.0/16"
  display_name   = "${var.project_name}-vcn"
  dns_label      = var.project_name
}

resource "oci_core_internet_gateway" "main" {
  compartment_id = oci_identity_compartment.opseron.id
  vcn_id         = oci_core_vcn.main.id
  display_name   = "${var.project_name}-igw"
  enabled        = true
}

resource "oci_core_route_table" "public" {
  compartment_id = oci_identity_compartment.opseron.id
  vcn_id         = oci_core_vcn.main.id
  display_name   = "${var.project_name}-public-rt"

  route_rules {
    destination       = "0.0.0.0/0"
    network_entity_id = oci_core_internet_gateway.main.id
  }
}

resource "oci_core_subnet" "public" {
  compartment_id    = oci_identity_compartment.opseron.id
  vcn_id            = oci_core_vcn.main.id
  cidr_block        = "10.0.1.0/24"
  display_name      = "${var.project_name}-public-subnet"
  dns_label         = "public"
  route_table_id    = oci_core_route_table.public.id
  security_list_ids = [oci_core_security_list.main.id]
}

# ── Security List (firewall) ──────────────────────────────────────────────────

resource "oci_core_security_list" "main" {
  compartment_id = oci_identity_compartment.opseron.id
  vcn_id         = oci_core_vcn.main.id
  display_name   = "${var.project_name}-security-list"

  # Allow all outbound
  egress_security_rules {
    destination = "0.0.0.0/0"
    protocol    = "all"
  }

  # SSH
  ingress_security_rules {
    protocol = "6" # TCP
    source   = "0.0.0.0/0"
    tcp_options { min = 22; max = 22 }
  }

  # HTTP
  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"
    tcp_options { min = 80; max = 80 }
  }

  # HTTPS
  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"
    tcp_options { min = 443; max = 443 }
  }

  # k3s API (for kubectl / CI/CD)
  ingress_security_rules {
    protocol = "6"
    source   = "0.0.0.0/0"
    tcp_options { min = 6443; max = 6443 }
  }
}

# ── Compute Instance (ARM A1 — Always Free) ───────────────────────────────────

data "oci_identity_availability_domains" "ads" {
  compartment_id = var.tenancy_ocid
}

resource "oci_core_instance" "app" {
  compartment_id      = oci_identity_compartment.opseron.id
  availability_domain = data.oci_identity_availability_domains.ads.availability_domains[0].name
  display_name        = "${var.project_name}-${var.environment}"
  shape               = var.instance_shape

  shape_config {
    ocpus         = var.instance_ocpus
    memory_in_gbs = var.instance_memory_gb
  }

  source_details {
    source_type = "image"
    source_id   = var.ubuntu_image_ocid  # Ubuntu 22.04 ARM OCID for your region
  }

  create_vnic_details {
    subnet_id        = oci_core_subnet.public.id
    assign_public_ip = true
    display_name     = "${var.project_name}-vnic"
  }

  metadata = {
    ssh_authorized_keys = file(var.ssh_public_key_path)
    user_data = base64encode(<<-EOF
      #!/bin/bash
      apt-get update -y
      apt-get install -y docker.io docker-compose-plugin iptables-persistent
      usermod -aG docker ubuntu
      # Open ports in OS firewall (Oracle Cloud blocks by default)
      iptables -I INPUT -p tcp --dport 80 -j ACCEPT
      iptables -I INPUT -p tcp --dport 443 -j ACCEPT
      iptables -I INPUT -p tcp --dport 6443 -j ACCEPT
      netfilter-persistent save
    EOF
    )
  }
}

# ── PostgreSQL (self-hosted on same VM for free tier) ─────────────────────────
# For production with budget, use OCI Autonomous Database or a separate VM.
# The app VM runs Postgres in Docker via docker-compose.yml.

# ── Reserved Public IP ────────────────────────────────────────────────────────

resource "oci_core_public_ip" "app" {
  compartment_id = oci_identity_compartment.opseron.id
  lifetime       = "RESERVED"
  display_name   = "${var.project_name}-public-ip"
  private_ip_id  = data.oci_core_private_ips.app_vnic.private_ips[0].id
}

data "oci_core_vnic_attachments" "app" {
  compartment_id = oci_identity_compartment.opseron.id
  instance_id    = oci_core_instance.app.id
}

data "oci_core_private_ips" "app_vnic" {
  vnic_id = data.oci_core_vnic_attachments.app.vnic_attachments[0].vnic_id
}
