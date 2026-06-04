# AI-Powered Customer Service Agent — Walk-In Clinic

> A production-grade, AWS-native automated customer service system that handles patient appointment booking via phone and SMS, powered by Amazon Connect, Amazon Lex, and Amazon Bedrock (Claude). Built end-to-end using Claude Code.

---

## 🧩 The Problem

Walk-in clinics are overwhelmed with repetitive administrative calls — patients calling to book, cancel, or reschedule appointments, ask about clinic hours, and get basic health guidance. Staff spend significant time on tasks that don't require human judgment, pulling them away from patient care.

Most clinics lack the budget or technical resources for enterprise contact centre automation. This project delivers enterprise-grade AI automation at a fraction of the cost.

---

## 💡 The Solution

A fully automated, multi-channel patient communication system built on AWS — handling inbound phone calls and SMS, understanding patient intent through conversational AI, managing the full appointment lifecycle, and notifying patients automatically. No hold times. No manual scheduling.

---

## 🏗️ Architecture

```
Patient (Phone Call / SMS)
         │
         ▼
┌─────────────────────────────┐
│      Amazon Connect          │  ← Cloud contact centre
│  (Inbound phone + SMS flow)  │     handles all patient channels
└────────────┬────────────────┘
             │
             ▼
┌─────────────────────────────┐
│        Amazon Lex            │  ← Conversational AI
│  (Intent recognition &       │     understands what the
│   dialogue management)       │     patient is asking for
└────────────┬────────────────┘
             │
             ▼
┌─────────────────────────────┐
│       AWS Lambda             │  ← Business logic layer
│  (Orchestration & routing)   │     validates, routes, and
│                              │     executes appointment logic
└──────┬──────────┬───────────┘
       │          │
       ▼          ▼
┌──────────┐  ┌──────────────────────────┐
│ DynamoDB │  │     Amazon Bedrock        │
│ Appt &   │  │  (Claude — AI reasoning   │
│ Patient  │  │   for complex queries &   │
│ Records  │  │   natural conversation)   │
└──────────┘  └──────────────────────────┘
       │
       ▼
┌─────────────────────────────┐
│     Amazon SNS / SES         │  ← Patient notifications
│  (SMS confirmations &        │     automatic booking
│   email reminders)           │     confirmations & reminders
└─────────────────────────────┘
       │
       ▼
┌─────────────────────────────┐
│      API Gateway             │  ← External integrations
│   + S3 Document Storage      │     webhooks, clinic CMS,
│                              │     document management
└─────────────────────────────┘
```

---

## 🛠️ Full AWS Stack

| Service | Role |
|---|---|
| **Amazon Connect** | Cloud contact centre — manages all inbound phone and SMS patient interactions |
| **Amazon Lex** | Conversational AI — intent classification, slot filling, and multi-turn dialogue |
| **Amazon Bedrock (Claude)** | LLM reasoning — handles nuanced queries, complex triage, and natural language responses |
| **AWS Lambda** | Serverless orchestration — appointment logic, validation, and workflow routing |
| **Amazon DynamoDB** | NoSQL database — stores appointment records and patient interaction history |
| **Amazon SNS / SES** | Notifications — sends SMS confirmations and email reminders to patients |
| **Amazon API Gateway** | HTTP API layer — external integrations and webhook endpoints |
| **Amazon S3** | Document storage — stores intake forms, clinic resources, and logs |

---

## ✨ Key Features

### 📞 Multi-Channel Patient Access
- Patients call the clinic's number and speak naturally with the AI agent
- SMS-based interactions for appointment management without a phone call
- Amazon Connect routes all channels through a unified contact flow

### 🗓️ Full Appointment Lifecycle
- **Book** — patients book new appointments through natural conversation
- **Cancel** — cancellations handled automatically with slot release
- **Reschedule** — full rescheduling flow with availability checking
- Real-time DynamoDB sync ensures no double-bookings

### 🧠 AI-Powered Understanding
- **Amazon Lex** handles intent recognition and structured dialogue
- **Amazon Bedrock (Claude)** steps in for complex, nuanced patient queries
- Graceful fallback to human staff when the AI reaches confidence limits

### 📬 Automated Patient Notifications
- Instant SMS confirmation on booking (via Amazon SNS)
- Email appointment reminders (via Amazon SES)
- Cancellation confirmations sent automatically

### ⚙️ Staff Workflow Automation
- Internal Lambda triggers eliminate manual scheduling data entry
- DynamoDB-backed dashboards give clinic staff real-time appointment views
- Measurable reduction in administrative workload

---

## 📈 Outcome

Significant reduction in staff time spent on repetitive phone-based scheduling. Patients get instant responses 24/7 without waiting on hold. Clinic staff focus on patient care rather than administrative calls.

---

## 🔒 Note on Source Code

The full implementation is maintained in a private repository to protect clinic-specific configuration, patient data architecture, and business logic. Architecture details and implementation approach are available upon request for legitimate hiring or collaboration inquiries.

---

## 👤 Builder

Built by **Peter Odia** — AI-native product builder and solutions architect based in Toronto.

Specializes in building AI-powered systems using AWS infrastructure and modern LLM tooling, assembled rapidly using Claude Code.

[![LinkedIn](https://img.shields.io/badge/LinkedIn-Peter_Odia-0077B5?style=flat&logo=linkedin)](https://www.linkedin.com/in/peter-odia-b70a19164/)
[![Portfolio](https://img.shields.io/badge/Portfolio-peterodia.info-000000?style=flat&logo=vercel)](https://peterodia.info)
[![GitHub](https://img.shields.io/badge/GitHub-Peter07odia-181717?style=flat&logo=github)](https://github.com/Peter07odia)
