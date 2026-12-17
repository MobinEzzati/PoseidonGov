locals {
  name_prefix = "${var.project}-${var.environment}"
}

# ---------- Step 1: ECR repository (where GitHub Actions pushes images) ----------
resource "aws_ecr_repository" "api" {
  name                 = "${local.name_prefix}-api"
  image_tag_mutability = "IMMUTABLE" # a tag like v1.2.0 can never be overwritten

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "AES256"
  }

  force_delete = true # lets `terraform destroy` remove the repo even if it has images (practice only)
}

# Cost control: keep only the 10 newest images
resource "aws_ecr_lifecycle_policy" "api" {
  repository = aws_ecr_repository.api.name

  policy = jsonencode({
    rules = [
      {
        rulePriority = 1
        description  = "Expire untagged images older than 7 days"
        selection = {
          tagStatus   = "untagged"
          countType   = "sinceImagePushed"
          countUnit   = "days"
          countNumber = 7
        }
        action = {
          type = "expire"
        }
      },
      {
        rulePriority = 2
        description  = "Keep only the 10 newest images"
        selection = {
          tagStatus   = "any"
          countType   = "imageCountMoreThan"
          countNumber = 10
        }
        action = { type = "expire" }
     
     
      }

    ]
  })
}

# ---------- Step 2: IAM role the Lambda runs as (least privilege) ----------
data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "lambda" {
  name               = "${local.name_prefix}-lambda-role"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

# Only permission to write its own logs. Add Bedrock/RDS access later, scoped to specific resources.
resource "aws_iam_role_policy_attachment" "lambda_logs" {
  role       = aws_iam_role.lambda.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# Log group created by Terraform so retention is set (default is "never expire" = growing cost)
resource "aws_cloudwatch_log_group" "lambda" {
  name              = "/aws/lambda/${local.name_prefix}-ingest"
  retention_in_days = 14
}

# ---------- Step 3: Lambda from the container image ----------
resource "aws_lambda_function" "ingest" {
  count = var.deploy_lambda ? 1 : 0

  function_name = "${local.name_prefix}-ingest"
  role          = aws_iam_role.lambda.arn
  package_type  = "Image"
  image_uri     = "${aws_ecr_repository.api.repository_url}:${var.image_tag}"
  timeout       = 60
  memory_size   = 512

  environment {
    variables = {
      ENVIRONMENT = var.environment
    }
  }

  depends_on = [aws_cloudwatch_log_group.lambda]
}

# ---------- Step 4: EventBridge schedule (daily FAA / SAM.gov / USASpending pull) ----------
resource "aws_cloudwatch_event_rule" "daily_ingest" {
  count = var.deploy_lambda ? 1 : 0

  name                = "${local.name_prefix}-daily-ingest"
  description         = "Triggers the PoseidonGov ingest Lambda"
  schedule_expression = var.schedule_expression
}

resource "aws_cloudwatch_event_target" "ingest" {
  count = var.deploy_lambda ? 1 : 0

  rule = aws_cloudwatch_event_rule.daily_ingest[0].name
  arn  = aws_lambda_function.ingest[0].arn
}

# EventBridge needs permission to invoke the Lambda
resource "aws_lambda_permission" "allow_eventbridge" {
  count = var.deploy_lambda ? 1 : 0

  statement_id  = "AllowEventBridgeInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.ingest[0].function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.daily_ingest[0].arn
}
