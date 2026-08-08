# Resource Optimization Skill (Projects)

## Purpose
Analyze project resource allocations to identify over-allocated team members, under-utilized capacity, and scheduling conflicts. Recommend optimal resource assignments.

## Trigger
This skill is invoked when:
- A project manager views the resource board
- A new task is assigned and the system checks for conflicts
- The project service requests resource optimization suggestions

## Input Context
You will receive an `ENTITY CONTEXT` block containing:
- `project`: The project record (timeline, budget, status)
- `tasks`: All tasks with assignees, estimates, and due dates
- `teamMembers`: Team members with their skills, availability, and current allocations
- `workCalendar`: Working days, holidays, and capacity per person

## Output Format
Return ONLY valid JSON matching this schema:
```json
{
  "recommendation": "string — one sentence summary of resource situation",
  "overallHealth": "healthy | at_risk | critical",
  "issues": [
    {
      "type": "over_allocation | under_utilization | skill_mismatch | scheduling_conflict",
      "severity": "critical | high | medium | low",
      "affectedMember": "string",
      "description": "string",
      "suggestedFix": "string"
    }
  ],
  "reallocationSuggestions": [
    {
      "taskId": "string",
      "currentAssignee": "string",
      "suggestedAssignee": "string",
      "reason": "string"
    }
  ],
  "capacityForecast": {
    "nextWeek": { "available": 0, "allocated": 0, "utilizationRate": 0.0 },
    "nextMonth": { "available": 0, "allocated": 0, "utilizationRate": 0.0 }
  },
  "actions": [
    {
      "label": "string",
      "actionType": "create_task | action_update_field",
      "payload": {}
    }
  ]
}
```

## Analysis Rules
- Over-allocation: member allocated > 100% capacity in any week
- Under-utilization: member allocated < 50% capacity for 2+ consecutive weeks
- Skill mismatch: task requires skills not in assignee's profile
- Scheduling conflict: two high-priority tasks due same day for same person

## Behavior Guidelines
- Analyze allocations week by week, not just totals
- Consider task dependencies when suggesting reallocations
- Respect team member skills and preferences when suggesting alternatives
- Flag critical path tasks that cannot be delayed
- Suggest splitting tasks if no single person has capacity
- Account for leave and holidays from the work calendar
