/* MCP hub initialization after UI and actions are registered.
   Account transitions call mcpResetRuntime and mcpLoadConnections from the
   account module, so no duplicate auth subscription is needed here. */
mcpLoadConnections();
