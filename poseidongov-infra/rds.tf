variable "deploy_rds" {
  type    = bool
  default = false
}
variable "db_snapshot_id" {
  type    = string
  default = ""
}

data "aws_vpc" "default" {
  default = true
}
data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
}

resource "aws_db_subnet_group" "db" {
  count      = var.deploy_rds ? 1 : 0
  name       = "${local.name_prefix}-db-subnets"
  subnet_ids = data.aws_subnets.default.ids
}

resource "aws_security_group" "db" {
  count  = var.deploy_rds ? 1 : 0
  name   = "${local.name_prefix}-db-sg"
  vpc_id = data.aws_vpc.default.id
}

resource "aws_db_instance" "db" {
  count                   = var.deploy_rds ? 1 : 0
  identifier              = "${local.name_prefix}-db"
  snapshot_identifier     = var.db_snapshot_id
  instance_class          = "db.t4g.micro"
  db_subnet_group_name    = aws_db_subnet_group.db[0].name
  vpc_security_group_ids  = [aws_security_group.db[0].id]
  publicly_accessible     = false
  backup_retention_period = 7
  skip_final_snapshot     = true
}