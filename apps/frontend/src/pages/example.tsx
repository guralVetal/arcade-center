import UseEffectExample from "../components/UseEffectExample.js";
import { Card } from "antd";
import UseRefExample from "../components/UseRefExample.js";
import { UseReducerExample } from "../components/useReducerExample.js";
import { UseReducerExample2 } from "../components/useReducerExample2.js";
import { UseCallbackExample } from "../components/use-callback-example/UseCallbackExample.js";
import { UseCallbackExample2 } from "../components/use-callback-example/UseCallbackExample2.js";
import { UseMemoExample } from "../components/use-memo-example/UseMemoExample.js";
import { UseMemoExampleWith } from "../components/use-memo-example/UseMemoExampleWith.js";
import { MemoExample } from "../components/memo/MemoExample.js";
import { MeasuredHeight } from "../components/MeasuredHeight.js";

export const ExamplePage = () => {
  return (
    <>
      <h2>Приклади: </h2>
      <div className="example-page-cards example-page-body">
        <Card title="Приклад роботи useEffect хука" className="card-new">
          <UseEffectExample />
        </Card>
        <Card title="Приклад роботи useRef хука" className="card-new">
          <UseRefExample />
        </Card>
        <Card title="Приклад роботи без useReducer хука" className="card-new">
          <UseReducerExample />
        </Card>
        <Card title="Приклад роботи з useReducer хука2" className="card-new">
          <UseReducerExample2 />
        </Card>
        <Card title="Приклад роботи без useCallback" className="card-new">
          <UseCallbackExample />
        </Card>
        <Card title="Приклад роботи з useCallback2" className="card-new">
          <UseCallbackExample2 />
        </Card>
        <Card title="Приклад роботи без useMemo" className="card-new">
          <UseMemoExample />
        </Card>
        <Card title="Приклад роботи з useMemo" className="card-new">
          <UseMemoExampleWith />
        </Card>
        <Card title="Приклад роботи з Memo" className="card-new">
          <MemoExample />
        </Card>
        <Card title="Приклад роботи з UseLayoutEffect" className="card-new">
          <MeasuredHeight />
        </Card>
      </div>
    </>
  );
};
