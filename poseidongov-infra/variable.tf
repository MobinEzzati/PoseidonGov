variable "aws_region" {
  description = "AWS region to deploy into"
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Project name, used in resource names and tags"
  type        = string
  default     = "poseidongov"
}

variable "environment" {
  description = "Environment name (dev, test, prod)"
  type        = string
  default     = "dev"

  validation {
    condition     = contains(["dev", "test", "prod"], var.environment)
    error_message = "environment must be dev, test or prod."
  }
}

variable "owner" {
  description = "Who owns these resources (for the Owner tag)"
  type        = string
}

variable "cost_center" {
  description = "Cost allocation tag value"
  type        = string
  default     = "personal-projects"
}

variable "deploy_lambda" {
  description = "Set to true only after an image has been pushed to the ECR repo"
  type        = bool
  default     = false
}

variable "image_tag" {
  description = "Tag of the container image in ECR that Lambda should run (the commit SHA)"
  type        = string
  default     = null

  validation {
    condition     = !var.deploy_lambda || var.image_tag != null
    error_message = "Set image_tag when deploy_lambda is true."
  }
}

variable "schedule_expression" {
  description = "When EventBridge triggers the ingest Lambda"
  type        = string
  default     = "cron(0 4 * * ? *)" # every day at 04:00 UTC
}