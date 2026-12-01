import { createGame as createRuntime } from "../engine/src/game.js";
import { ARENA_CONTENT } from "../demo/content.js";
export * from "../demo/content.js";
export const createGame = (options = {}) => createRuntime({content: ARENA_CONTENT, ...options});
