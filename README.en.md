[中文](README.md) | [English](README.en.md)

# EventDesk · Event registration and check-in

[ZhiHua Technology (Shanghai Rujing Zhihua Information Technology Co., Ltd.)](https://www.zhuatech.cn/) · v1.1.0 · Spring Boot 4, Vue 3 and MySQL 8.4

For community events, workshops and meetups. Publish an event, share its registration QR code, manage attendance and check entire groups in and out. Fees are recorded after offline payment.

**Source available for non-commercial study.** For licensing and customization contact [han@zhuatech.cn](mailto:han@zhuatech.cn) or [jack@zhuatech.cn](mailto:jack@zhuatech.cn). WhatsApp [+86 17521234993](https://wa.me/8617521234993).

#### Events and availability

![Events and availability](docs/images/apply.png)

## Group registration

Choose a session, provide a contact number, answer the organizer’s question and add up to nine companions. Pending requests reserve seats. An optional waitlist promotes whole groups in order when seats become available before registration closes.

<img src="docs/images/mobile.png" width="224" alt="Mobile list"> <img src="docs/images/form.png" width="224" alt="Registration form"> <img src="docs/images/pending.png" width="224" alt="Pending review">

### Personal pass

Approved groups present a single-use QR code. Staff verify the group before check-in. Screenshots use simulated records and a spent pass.

<img src="docs/images/pass.png" width="224" alt="Pass"> <img src="docs/images/inside.png" width="224" alt="Checked in"> <img src="docs/images/departed.png" width="224" alt="Checked out">

## Organizer and staff tools

Choose team review, admin review or automatic approval. Duplicate an event, pause registration, add seats or register someone at the desk. Only administrators can record offline payments and full refunds. No online payment gateway is included.

#### Check-in desk

![Check-in desk](docs/images/desk.png)

#### Pass verification

![Pass verification](docs/images/verify.png)

#### Event management

![Event management](docs/images/manage.png)

#### Publish an event

![Publish an event](docs/images/editor.png)

#### Offline payment record

![Offline payment record](docs/images/payment.png)

## Reports and permissions

Review signups, attendance, departures and net receipts by event. CSV exports contain totals only. Restricted numbers cannot register and their outstanding entries are revoked.

#### Attendance report

![Attendance report](docs/images/stats.png)

#### Organization settings

![Organization settings](docs/images/site.png)

<details>
<summary>Front desk, restricted numbers, staff access and audit screenshots</summary>

#### Front desk registration

![Front desk registration](docs/images/counter.png)

#### Restricted numbers

![Restricted numbers](docs/images/blocks.png)

#### Sign-in

![Sign-in](docs/images/login.png)

#### Staff accounts

![Staff accounts](docs/images/accounts.png)

Search by name or account and filter by status. View or edit an employee without losing your place in the list.

![Employee details](docs/images/staff-detail.png)

![Edit employee](docs/images/staff-edit.png)

<img src="docs/images/staff-phone.png" width="224" alt="Staff list"> <img src="docs/images/staff-view.png" width="224" alt="Details"> <img src="docs/images/staff-form.png" width="224" alt="Edit">

#### Roles

![Roles](docs/images/roles.png)

#### Create a role

![Create a role](docs/images/permission.png)

#### Departments

![Departments](docs/images/orgs.png)

#### Menu settings

![Menu settings](docs/images/menus.png)

#### Audit log

![Audit log](docs/images/audit.png)

</details>

## Installation

Use Node.js 24.19, Docker Compose v2 and BuildKit. Allow access to npm, Maven Central and container registries. Run from the repository root on a fresh installation.

```sh
node scripts/init-env.js
docker compose config --quiet
docker compose up -d --build --wait --wait-timeout 180
curl -fsS http://127.0.0.1:4340/api/health
```

After the health check returns UP, open the [registration form](http://127.0.0.1:4340/#apply), [my entries](http://127.0.0.1:4340/#mine), [staff desk](http://127.0.0.1:4340/#desk), [restricted numbers](http://127.0.0.1:4340/#blocks) or [console](http://127.0.0.1:4340/admin.html). Sign in as admin using ADMIN_PASSWORD in the local `.env` and change it. Existing accounts retain their passwords.

[Configuration](.env.example) covers WEB_PORT, COOKIE_SECURE, initial admin and MySQL passwords and ENGINE_SECRET. First startup provisions zhuatech_eventdesk with four organizing teams, four roles, seven menus and no events or registrations. Publish your first event from [event management](http://127.0.0.1:4340/#manage) after signing in.

## Architecture and directory

| Module | Purpose |
| --- | --- |
| [frontend/src](frontend/src) and [public](public) | Vue 3, Vite and local Wind assets for participants, staff and administrators |
| [backend](backend) | Java 21, Spring Boot 4, Spring Security, BCrypt, JPA and JDBC. A site lock serializes writes to entries, reporting rows and audit records within a transaction |
| [entries.js](entries.js) and [engine.js](engine.js) | Internal Node.js 24 service for capacity, approvals, single-use passes and participant isolation. The UI polls every six seconds |
| [Database migrations](backend/src/main/resources/db/migration) | Flyway V1–V4 create the directory, site snapshot, entries, audit records, attendance constraints and indexes |
| [compose.yaml](compose.yaml) and [scripts](scripts) | Nginx, API, rules service and MySQL. Secret generation, backup and restore |

## Verification and deployment

Use an isolated empty database for [tests](test). They create staff accounts and sample entries. Docker builds check Vue formatting, lint, compilation and backend tests. Screenshots are saved locally under review/enterprise.

```sh
npm ci --ignore-scripts
npm run verify
npx playwright install chromium
WEB_PORT=15332 node scripts/init-env.js .env.qa
docker compose -p eventdeskqa --env-file .env.qa up -d --build --wait --wait-timeout 180
CHANNEL=chromium QUEUE_TEST_ENV=.env.qa npm run test:enterprise
CHANNEL=chromium QUEUE_TEST_ENV=.env.qa node test/console.js
docker compose -p eventdeskqa --env-file .env.qa stop
```

- Use same-origin HTTPS with COOKIE_SECURE enabled and isolate internal services. Check `docker compose ps` and `docker compose logs --tail=80 backend` if startup fails. Run `npm run backup` before upgrades. Start MySQL alone in a fresh project and run `node scripts/database.js restore-new FILE.sql` with the matching checksum. Verify before switching over. See the [operations guide in Chinese](docs/operations.md).
- Personal registration history depends on a 30-day cookie in the original browser. Each group uses one pass for joint entry and exit. Verify identity at the desk. Possession of a pass or phone number does not establish identity.
- Single-site learning edition. Includes web-based reviews and local QR decoding. No SMS or WeChat notifications, ID or face verification, turnstiles or multi-site synchronization. Review permissions are assigned by team. The snapshot grows with history. Restrict access, define retention rules and keep configuration and backups private.

## Support and terms

Include versions, steps and sanitized screenshots in [issues](https://github.com/zhuatech-han/zhuatech-eventdesk/issues). Include regression tests with contributions. Report security concerns privately to [han@zhuatech.cn](mailto:han@zhuatech.cn).

The source is available for personal study, technical research and non-commercial exchange. Commercial use, enterprise deployment and custom development require prior written authorization. Provided as is without warranty under the [ZhuaTech Non-Commercial Source License](LICENSE). [Third-party terms](vendor/README.md) remain in effect. Design process adapted from [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (@heydamir), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
