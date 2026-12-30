# Project report — NEXORA

**Codec Technologies | Project 4: Real-Time Chat Application**

## Objective
Build a responsive full-stack chat platform demonstrating real-time communication, persistent data and authenticated user access.

## Scope and implementation
| Internship requirement | Implementation |
|---|---|
| React frontend | Responsive inbox, conversation, details, authentication and profile |
| Node.js + Socket.IO | Express server with authenticated Socket.IO events |
| MongoDB | Users, sessions, chats, messages, indexes and persistence |
| Socket rooms/events/lifecycle | Per-user/session rooms, connect/disconnect, message/typing/receipt events |
| Persistent chat storage | MongoDB storage plus local dev file adapter |
| User presence | Multi-connection online status and last-seen time |
| Message timestamps | Persisted ISO timestamps and local formatted display |
| Auth and API logic | JWT cookie sessions, password hashing, membership and owner checks |
| Scalable architecture | Layered API/service/storage; distinct realtime routing; pagination and indexes |

## Demonstration checklist
1. Launch demo workspace.
2. Open two independent browser profiles; sign in as Alex and Maya.
3. Choose Product Studio in both.
4. Type a message and observe the other client’s typing indicator.
5. Send and receive the message instantly; open the conversation to see read receipt.
6. Show reply, reaction, edit, delete, search, and direct/group creation.
7. Show profile, dark/light theme and mobile layout.
8. Restart server and verify persisted history. Configure MongoDB for submission and demonstrate the database collections.
