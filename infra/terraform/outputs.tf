output "instance_id" {
  description = "Oracle Cloud compute instance OCID"
  value       = oci_core_instance.app.id
}

output "public_ip" {
  description = "Reserved public IP — point your domain A record here"
  value       = oci_core_public_ip.app.ip_address
}

output "ssh_command" {
  description = "SSH command to connect to the instance"
  value       = "ssh ubuntu@${oci_core_public_ip.app.ip_address}"
}

output "compartment_id" {
  description = "OCI compartment OCID"
  value       = oci_identity_compartment.opseron.id
}

output "vcn_id" {
  description = "VCN OCID"
  value       = oci_core_vcn.main.id
}

output "next_steps" {
  description = "What to do after terraform apply"
  value       = <<-EOT
    1. Point your domain A record → ${oci_core_public_ip.app.ip_address}
    2. SSH in: ssh ubuntu@${oci_core_public_ip.app.ip_address}
    3. Clone repo and run: docker compose up -d
       OR run k3s setup: bash infra/k3s/setup.sh
  EOT
}
