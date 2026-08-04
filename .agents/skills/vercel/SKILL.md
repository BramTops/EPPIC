---
name: vercel
description: >-
  Use this skill when configuring Vercel deployments, managing environment variables, configuring vercel.json, or using the Vercel CLI.
---

# Vercel Deployment & Configuration Skill

Guide for deploying web applications, configuring environments, serverless functions, and managing deployments with Vercel.

## Key Capabilities & Procedures

### 1. Vercel CLI Commands
- **Link Project**: `npx vercel link`
- **Development**: `npx vercel dev`
- **Preview Deployment**: `npx vercel`
- **Production Deployment**: `npx vercel --prod`
- **Environment Variables**:
  - Pull variables: `npx vercel env pull .env.local`
  - Add variable: `npx vercel env add <key>`

### 2. Project Configuration (`vercel.json`)
- Use `vercel.json` for custom build commands, headers, rewrites, and redirects.
- Keep secrets in Vercel Environment Variables dashboard or CLI, never in source.

### 3. Deployment Verification Workflow
- Test local build (`npm run build`) prior to deployment.
- Verify preview deployment URLs and environment variable injection post-deploy.
