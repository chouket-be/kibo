import type { Chapter } from '../../../types/course';

export const ch01: Chapter = {
  id: 'ch01', courseId: 'sample-101', num: 1,
  title: 'Following an IPv4 packet', estimatedMinutes: 25,
  summary: 'Choose a route by its prefix, then trace the lifetime of a packet one router at a time.',
  sources: ['[RFC 1812 · IPv4 routers, §§5.2.4 and 5.3.1](https://www.rfc-editor.org/rfc/rfc1812.html)'],
  sections: [
    {
      id: 'prefix', title: 'Which exit does the router choose?',
      markdown: `A host A sends a packet to B at **10.4.2.20**. The packet carries its final destination. Each router must independently choose its next hop, the neighbor to which it will send the packet. It does not need the entire path.

:::def Network prefix
An IPv4 address has 32 bits, written as four 8-bit numbers. The slash in 10.4.2.0/24 says to compare the first 24 bits: here, the first three numbers. A /16 compares two numbers. A /0 compares no bits and therefore matches every address.
:::

| Destination prefix at R1 | Next hop | Matches B? |
| --- | --- | --- |
| 10.4.2.0/24 | R2 | Yes, first three numbers match |
| 10.4.0.0/16 | R4 | Yes, first two match |
| 0.0.0.0/0 | R4 | Always |

:::example Longest matching prefix
Keep only the matching entries. Of lengths 24, 16 and 0, the longest is 24. R1 sends the packet to **R2**. For 10.4.9.20, the third number differs: /24 drops out and R4 wins via /16. Reordering the rows changes neither result.
:::

:::warn
A longer prefix means a smaller set of addresses, not a longer journey. A prefix need not end on an 8-bit boundary: for /25 you also compare the first bit of the last number.
:::`,
      keyPoints: ['Match the destination first. Of the matching routes, use the longest prefix.'],
      questionIds: ['route'],
    },
    {
      id: 'lifetime', title: 'How far can the packet travel?',
      markdown: `A wrong route can send a packet in circles. IPv4 limits its lifetime with an 8-bit counter, **Time To Live** (TTL). In this model, each router subtracts one before forwarding. If the result is zero, it discards this unicast packet and sends an ICMP Time Exceeded message back to A. Neither endpoint forwards the packet.

**A → R1 → R2 → R3 → B**. R4 is an alternative exit at R1, not part of this path. R2 sends the packet toward R3 and R3 can reach B directly.

:::algo Trace a packet
Write down the incoming counter. Subtract one. Stop on zero; otherwise choose the next hop and carry the new counter to it. Only a packet that reaches B counts as delivered.
:::

:::example Two runs on the same path
| Initial TTL | After R1 | After R2 | After R3 | Result |
| --- | --- | --- | --- | --- |
| 3 | 2 | 1 | 0 | Discarded at R3 |
| 4 | 3 | 2 | 1 | Delivered to B |

With $h$ forwarding routers the final counter is $T-h$ if the packet arrives. Since it must stay positive, the minimum starting value is $h+1$. Counting links instead of forwarding routers obscures why a value of three fails here.
:::

[Predict the outcome and step through the network](#/course/sample-101/ch01/sims). Try 2, then 4. Explain which decision changes and why the destination never changes. [Compare your trace with the lab notebook](#/course/sample-101/ch01/labs).

:::exam
A missing ICMP reply does not prove delivery. A real network may filter or rate-limit these messages. The exercise assumes replies are sent and only the counter can cause a drop.
:::`,
      keyPoints: ['For $h$ routers, delivery requires $T>h$. The destination host does not decrement TTL.'],
      questionIds: ['expiry'], exerciseIds: ['detour'],
    },
  ],
  glossary: [
    { id: 'prefix', term: 'Prefix length', def: 'Number of leading address bits a route requires to match.' },
    { id: 'ttl', term: 'TTL', def: 'IPv4 lifetime counter reduced at each forwarding router.' },
  ],
  flashcards: [
    { id: 'fc-prefix', q: 'When /16 and /24 both match, which wins?', a: '/24: it specifies more leading bits.' },
    { id: 'fc-ttl', q: 'What if a router receives an ordinary unicast packet with TTL 1?', a: 'It drops the packet instead of forwarding it. Normally it sends ICMP Time Exceeded.' },
  ],
  quiz: [
    { id: 'route', type: 'mcq', q: 'Which R1 entry wins for 10.4.5.20?', options: ['10.4.2.0/24', '10.4.0.0/16', '0.0.0.0/0'], answer: 1, explain: '5 differs from 2, so /24 does not match. Both remaining routes match, but /16 is more specific than /0.' },
    { id: 'expiry', type: 'tf', q: 'With initial TTL 2, the packet leaves R2 for R3.', answer: false, explain: 'It leaves R1 with 1. R2 decrements to zero and discards it.' },
  ],
  exercises: [{
    id: 'detour', title: 'One extra router', source: 'Routing lab', difficulty: 'medium',
    statement: 'A detour inserts one router between R2 and R3. Predict the fate of a packet sent with TTL 4. What is the smallest change that restores delivery?',
    hints: ['Count only forwarding routers on the new path.', 'The receiving host must get a strictly positive value.'],
    solution: 'There are four routers. The successive counters are 3, 2, 1 and 0: the packet expires at R3. Set the initial TTL to 5. It now reaches B with $5-4=1$. No smaller integer can work because $T-4>0$ is required.',
  }],
};
