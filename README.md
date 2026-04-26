# MLOps RAG Eval Platform

MLOps 平台是一个用于大语言模型 RAG（检索增强生成）系统的专业评测与诊断平台。本平台提供多步解析管线、沙箱管理、自动化评测流以及详细的分块快照与链路诊断视图。

## 项目架构

本项目采用前后端分离，并依赖现有的基础设施（`metalm-base` 共享容器）。

- **Frontend**: 基于 React + Vite + TailwindCSS 
- **Backend**: 基于 FastAPI + Celery + SQLModel
- **Database / Cache / Storage**: PostgreSQL, Redis, MongoDB, MinIO

## 本地启动指南

为了避免端口冲突并提高资源利用率，本项目的基础设施依赖于宿主机上运行的 `metalm-base-*` 共享容器（PostgreSQL、Redis、MinIO）。MLOps 服务会使用相同的网络（`metalm-base-net`），并创建自身专属的数据库、缓存 DB 和存储桶。

### 1. 确保基础网络与容器可用
在启动本平台前，请确保宿主机上已成功部署 `metalm-base-*` 容器，并存在 `metalm-base-net` Docker 网络。

### 2. 初始化环境变量
首次部署时，需要从配置模板复制生成真正的 `.env` 文件：

```bash
cd backend
cp .env.example .env
cd ..
```

### 3. 一键启动
本项目所有的核心服务（包括 MongoDB、Backend、Celery Worker 和 Frontend）已经整合在一个 Docker Compose 文件中，并配置好所有的跨容器域名解析与端口映射。

```bash
# 进入 docker 目录
cd docker

# 使用 docker-compose 启动所有服务（如需重新构建镜像请添加 --build 参数）
docker compose up -d --build
```

### 4. 访问服务
服务启动后，可以通过以下端口访问系统：

- **Frontend (Web 界面)**: [http://localhost:23088](http://localhost:23088)
- **Backend (API 接口)**: [http://localhost:23000/docs](http://localhost:23000/docs)

*(注意：测试与演示数据会在后端 API 首次启动时自动通过 seed 脚本注入到数据库与存储引擎中。)*
