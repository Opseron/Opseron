variable "tenancy_ocid" {
  description = "Oracle Cloud tenancy OCID"
  type        = string
  sensitive   = true
}

variable "user_ocid" {
  description = "Oracle Cloud user OCID"
  type        = string
  sensitive   = true
}

variable "fingerprint" {
  description = "API key fingerprint"
  type        = string
  sensitive   = true
}

variable "private_key_path" {
  description = "Path to OCI API private key file"
  type        = string
  default     = "~/.oci/oci_api_key.pem"
}

variable "region" {
  description = "Oracle Cloud region. Production: af-casablanca-1 (Casablanca, Morocco)"
  type        = string
  default     = "af-casablanca-1"
}

variable "project_name" {
  description = "Project name used as prefix for all resources"
  type        = string
  default     = "opseron"
}

variable "environment" {
  description = "Environment: staging or production"
  type        = string
  default     = "production"

  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "Must be staging or production."
  }
}

variable "instance_shape" {
  description = "OCI compute shape. VM.Standard.A1.Flex = ARM Always Free"
  type        = string
  default     = "VM.Standard.A1.Flex"
}

variable "instance_ocpus" {
  description = "Number of OCPUs (Always Free: up to 4 total across all A1 instances)"
  type        = number
  default     = 4
}

variable "instance_memory_gb" {
  description = "Memory in GB (Always Free: up to 24 GB total)"
  type        = number
  default     = 24
}

variable "ubuntu_image_ocid" {
  description = "Ubuntu 24.04 ARM image OCID for your region. Find at: https://docs.oracle.com/en-us/iaas/images/"
  type        = string
  # Production: af-casablanca-1 — Canonical-Ubuntu-24.04-aarch64-2025.12.09-0
  # Update this OCID when the image is refreshed or region changes
  default     = "ocid1.image.oc1.af-casablanca-1.aaaaaaaav4cqzxqzqzxqzxqzxqzxqzxqzxqzxqzxqzxqzxqzxqzxqzxqzxq"
}

variable "ssh_public_key_path" {
  description = "Path to your SSH public key"
  type        = string
  default     = "~/.ssh/id_rsa.pub"
}
