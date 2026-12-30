// Generated from agent30.js by build31.sh: the actions Prodi offers to connected apps.
module.exports = [
  {
    name: "get_today",
    description: "Today's overview: open tasks for today, overdue due dates, focus sessions done against the daily goal, the streak and what the timer is doing.",
    readOnly: true,
    input: { type: "object", properties: {} },
  },
  {
    name: "list_tasks",
    description: "List tasks. view is today, upcoming, all, done or pinned. Optional query filters by words in the title, and list by list name.",
    readOnly: true,
    input: { type: "object", properties: { view: { type: "string", enum: ["today", "upcoming", "all", "done", "pinned"] }, query: { type: "string" }, list: { type: "string" }, limit: { type: "number" } } },
  },
  { name: "get_task", description: "Everything about one task, including its notes and steps.", readOnly: true, input: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  { name: "list_lists", description: "All lists with how many open tasks each has.", readOnly: true, input: { type: "object", properties: {} } },
  {
    name: "create_task",
    description: "Create a task. Dates take 2026-11-14, today, tomorrow or a weekday. start_date is when to work on it, due_date is the deadline. Steps become a checklist.",
    input: {
      type: "object",
      properties: {
        title: { type: "string" },
        notes: { type: "string" },
        start_date: { type: "string" },
        time: { type: "string", description: "24 hour time, like 09:30" },
        due_date: { type: "string" },
        priority: { type: "string", enum: ["high", "medium", "low", "none"] },
        list: { type: "string", description: "List name" },
        tags: { type: "array", items: { type: "string" } },
        steps: { type: "array", items: { type: "string" } },
        pinned: { type: "boolean" },
      },
      required: ["title"],
    },
  },
  {
    name: "update_task",
    description: "Change a task. Only the fields you give change. Use an empty string to clear a date, the list or the time.",
    input: {
      type: "object",
      properties: { id: { type: "string" }, title: { type: "string" }, notes: { type: "string" }, start_date: { type: "string" }, time: { type: "string" }, due_date: { type: "string" }, priority: { type: "string", enum: ["high", "medium", "low", "none"] }, list: { type: "string" }, tags: { type: "array", items: { type: "string" } }, add_steps: { type: "array", items: { type: "string" } } },
      required: ["id"],
    },
  },
  { name: "complete_task", description: "Mark a task done, or not done with done set to false.", input: { type: "object", properties: { id: { type: "string" }, done: { type: "boolean" } }, required: ["id"] } },
  { name: "pin_task", description: "Pin a task to the sidebar's Pinned section for quick access, or unpin it with pinned set to false.", input: { type: "object", properties: { id: { type: "string" }, pinned: { type: "boolean" } }, required: ["id"] } },
  { name: "create_list", description: "Create a list.", input: { type: "object", properties: { name: { type: "string" } }, required: ["name"] } },
  {
    name: "start_focus",
    description: "Start a focus session, for a task or a list, optionally with a length in minutes and a goal for the session.",
    input: { type: "object", properties: { task_id: { type: "string" }, list: { type: "string" }, minutes: { type: "number" }, goal: { type: "string" } } },
  },
  { name: "pause_focus", description: "Pause the timer.", input: { type: "object", properties: {} } },
  { name: "get_stats", description: "Focus and task numbers for the last week, month or year.", readOnly: true, input: { type: "object", properties: { range: { type: "string", enum: ["Week", "Month", "Year"] } } } },
  { name: "add_to_scratchbook", description: "Add text to the end of the Scratchbook.", input: { type: "object", properties: { text: { type: "string" } }, required: ["text"] } },
  { name: "delete_task", description: "Delete a task. The person is asked first.", destructive: true, input: { type: "object", properties: { id: { type: "string" } }, required: ["id"] } },
  {
    name: "search_tasks",
    description: "Find tasks with filters. status is open, done or all. overdue finds tasks whose start or due date has passed. no_date finds tasks without a start date. older_than_days finds tasks created that many days ago or more. Every filter is optional.",
    readOnly: true,
    input: { type: "object", properties: { query: { type: "string" }, list: { type: "string" }, tag: { type: "string" }, priority: { type: "string", enum: ["high", "medium", "low", "none"] }, status: { type: "string", enum: ["open", "done", "all"] }, overdue: { type: "boolean" }, no_date: { type: "boolean" }, older_than_days: { type: "number" }, start_from: { type: "string" }, start_to: { type: "string" }, limit: { type: "number" } } },
  },
  { name: "read_scratchbook", description: "Read the Scratchbook.", readOnly: true, input: { type: "object", properties: {} } },
  { name: "create_tasks", description: "Create several tasks at once. Each item takes the same fields as create_task.", input: { type: "object", properties: { tasks: { type: "array", items: { type: "object", properties: { title: { type: "string" }, notes: { type: "string" }, start_date: { type: "string" }, time: { type: "string" }, due_date: { type: "string" }, priority: { type: "string", enum: ["high", "medium", "low", "none"] }, list: { type: "string" }, tags: { type: "array", items: { type: "string" } }, steps: { type: "array", items: { type: "string" } }, pinned: { type: "boolean" } }, required: ["title"] } } }, required: ["tasks"] } },
  { name: "update_tasks", description: "Change several tasks at once, for example to move them to another day. Each item takes the same fields as update_task.", input: { type: "object", properties: { updates: { type: "array", items: { type: "object", properties: { id: { type: "string" }, title: { type: "string" }, notes: { type: "string" }, start_date: { type: "string" }, time: { type: "string" }, due_date: { type: "string" }, priority: { type: "string", enum: ["high", "medium", "low", "none"] }, list: { type: "string" }, tags: { type: "array", items: { type: "string" } }, add_steps: { type: "array", items: { type: "string" } } }, required: ["id"] } } }, required: ["updates"] } },
  { name: "toggle_step", description: "Tick or untick a step of a task. step is the step's text or its number, starting at 1.", input: { type: "object", properties: { task_id: { type: "string" }, step: { type: "string" }, done: { type: "boolean" } }, required: ["task_id", "step"] } },
  { name: "get_agenda", description: "The day as a schedule: timed tasks in order with their times, untimed tasks, and focus sessions. date is YYYY-MM-DD, today by default.", readOnly: true, input: { type: "object", properties: { date: { type: "string" } } } },
  { name: "set_status", description: "Set a task's status: todo, progress, postponed or done.", input: { type: "object", properties: { id: { type: "string" }, status: { type: "string", enum: ["todo", "progress", "postponed", "done"] } }, required: ["id", "status"] } },
  { name: "list_comments", description: "The comments on a task, with replies and whether each is resolved.", readOnly: true, input: { type: "object", properties: { task_id: { type: "string" } }, required: ["task_id"] } },
  { name: "add_comment", description: "Add a comment to a task, or a reply when parent_id is given.", input: { type: "object", properties: { task_id: { type: "string" }, text: { type: "string" }, parent_id: { type: "string" } }, required: ["task_id", "text"] } },
  { name: "list_scratch_pages", description: "The Scratchbook's pages with their groups and word counts.", readOnly: true, input: { type: "object", properties: {} } },
  { name: "read_scratch_page", description: "Read one Scratchbook page by its name or id.", readOnly: true, input: { type: "object", properties: { page: { type: "string" } }, required: ["page"] } },
  { name: "write_scratch_page", description: "Write to a Scratchbook page: mode append adds to the end, replace sets the whole text. A new page is made when the name is not found.", input: { type: "object", properties: { page: { type: "string" }, text: { type: "string" }, mode: { type: "string", enum: ["append", "replace"] } }, required: ["page", "text"] } },
  { name: "get_rewards", description: "Points balance, lifetime points, level, streak, and today's progress toward the daily target.", readOnly: true, input: { type: "object", properties: {} } },
  { name: "get_ai_usage", description: "Spark's token use this month, by feature and by model, and the person's own limits.", readOnly: true, input: { type: "object", properties: {} } },
];

// The CRM's actions, from crm/tools.cjs, so connected apps can find, add and change contacts, companies and deals.
const crmTools = require('./crm/tools.cjs');
module.exports.push(...crmTools.definitions, ...crmTools.pageDefinitions);
