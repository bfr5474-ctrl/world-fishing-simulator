// Shared WebSocket message protocol identifiers

export const MSG = {
  // Client -> Server
  C_JOIN: 'c_join',
  C_UPDATE_APPEARANCE: 'c_update_appearance',
  C_INPUT: 'c_input',
  C_CAMERA_MODE: 'c_camera_mode',
  C_CHAT: 'c_chat',
  C_PING: 'c_ping',
  C_WORLD_CMD: 'c_world_cmd', // Dev/Host world preview commands (time/weather)

  // Server -> Client
  S_WELCOME: 's_welcome',
  S_STATE: 's_state',
  S_PLAYER_JOIN: 's_player_join',
  S_PLAYER_LEAVE: 's_player_leave',
  S_PLAYER_UPDATED: 's_player_updated',
  S_CHAT: 's_chat',
  S_WORLD_EVENT: 's_world_event',
  S_PONG: 's_pong',
  S_ERROR: 's_error'
};
