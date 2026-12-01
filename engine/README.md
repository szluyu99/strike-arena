# Strike Engine · 横版动作运行时

无 DOM、无需 Canvas 的 ES 模块。引擎推进移动、跳跃、冲刺、命中、受击和计时器，返回本步事件；键盘、像素绘图、音画反馈以及角色美术都由游戏提供。它目前是单地面横版战斗基础，不是通用地图编辑器或多层平台物理系统。

从仓库根目录运行的最小例子：

```js
import { createSideScrollerEngine } from './engine/src/index.js';
import { ARENA_CONTENT } from './demo/content.js';
const runtime = createSideScrollerEngine({ content: ARENA_CONTENT, seed: 42 });
const events = runtime.step(1 / 60, { right: true, attackPressed: 1 });
console.log(runtime.state.player.x, events.map(e => e.type));
```

`step(dt, input)` 使用秒；`attackPressed` 是本步按下次数，`attack` 是持续按住状态。在下一步之前消费事件。`restart()` 重开，`setLoadout({skinId, weaponId})` 换装。修改内容时创建新的配置对象，不要原地修改正在运行的一局。

横版关卡不必使用竞技场战斗规则：`createLevel(levels)` 管理关卡顺序和完成状态；`createCamera()` 将追踪目标的世界坐标转换为视口偏移；`stepPlatform(body, input, platforms, dt, options)` 处理水平移动、重力及单向平台着陆。平台以 `[x, y, width, height]` 描述，人物坐标为左上角。绘制时减去摄像机偏移，不修改世界坐标。可运行的 [Trail 示例](../examples/trail/main.js) 包含掉落复位与抵达终点逻辑。

浏览器接线参考 [Demo 入口](../demo/main.js)。仓库根目录运行 `npm test` 可检查公开入口以及原游戏的连招、画面、输入和长时模拟。
