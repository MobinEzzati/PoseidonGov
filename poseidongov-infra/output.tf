output "ecr_repository_url" {
  description = "Push your Docker image here"
  value       = aws_ecr_repository.api.repository_url
}

output "lambda_role_arn" {
  description = "IAM role the Lambda runs as"
  value       = aws_iam_role.lambda.arn
}

output "lambda_function_name" {
  value = var.deploy_lambda ? aws_lambda_function.ingest[0].function_name : null
}