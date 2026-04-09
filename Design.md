# Agent Marketplace Design

## The Prompt

> Build an agent marketplace. A customer describes a home problem, a coordinator agent routes it to a plumbing business to book the job, and a fallback pings a human when the system can't complete the task. Agents must communicated via structured handoff (API / MCP Protocols), not chat history. Some basic UI translation on top. 

Based on first principles let's derive what we need to accomplish.

* Principle 1: Customer vs. System
A customer speaks in symptoms ("faucet is leaking"), whereas the system speaks in categories, capabilities, availability and confirmation. 
This is the reason for the coordinator. 
Since customers don't speak in the structured format that the system speak we need, effectively, a translation layer, that's the first layer of the coordinator.
Everything after the initial customer message **depends** on this translation. If we translate incorrectly we risk slowing everything downstream. 


* Principle 2: Jobs
A job is a guarantee. If something is booked it's guaranteed. It includes a technician, time, place, customer, and price. It is the systems job to produce that data.
Once produced, it needs to be persisted, in a database of somekind.
Naturally, this means that the system must progress from the customers message to a fully specified row consisting of the above data. Every step in the process either adds specificity or fails.
Abstracting a bit, all the system is is a pipeline of specificity-adders. For example, classification adds category, availability adds time, etc. 

* Principle 3

## Problem
A customer has a home problem, bursting pipes, AC not working, etc. They describe this problem in language. 
Many homeowners don't know plumbers, electricians, etc off the top of their head. 
Certainly, those businesses exist. This shows that there's a gap between "I have a problme" and "a technician is booked".
You need to understand the problem, find businesses that can fix it, book them, and confirm the booking.
Right now, that's a bunch of phone calls or Google searching. The goal of Agent Marketplace is to automate that routing.

## Issues & Constraints 
* Agents must speak to each other in structured fashion.
* Graceful fallback: if booking fails -> route to a human.
* Classification is tough, thus it's probablistic. We can take a guess as to what the root problem might be. 
* The system is deterministic. Everything outside of natural language translation is a deterministic function.
* No chat history. So we need to pass some level of memory to agents and control state.

## Architecture


![./ar]
