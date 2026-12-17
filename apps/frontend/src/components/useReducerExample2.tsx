import { useReducer } from "react";

interface TodoEntry {
  id: number;
  title: string;
  complete: boolean;
}

type TodoAction = { type: "COMPLETE"; id: number };

const initialTodos: TodoEntry[] = [
  { id: 1, title: "Todo 1", complete: false },
  { id: 2, title: "Todo 2", complete: false },
];

const reducer = (state: TodoEntry[], action: TodoAction): TodoEntry[] => {
  switch (action.type) {
    case "COMPLETE":
      return state.map((todo) =>
        todo.id === action.id ? { ...todo, complete: !todo.complete } : todo
      );
    default:
      return state;
  }
};

export const UseReducerExample2 = () => {
  const [todos, dispatch] = useReducer(reducer, initialTodos);

  const handleComplete = (todo: TodoEntry) => {
    dispatch({ type: "COMPLETE", id: todo.id });
  };

  return (
    <>
      {todos.map((todo) => (
        <div key={todo.id}>
          <label>
            <input
              type="checkbox"
              checked={todo.complete}
              onChange={() => handleComplete(todo)}
            />
            {todo.title}
          </label>
        </div>
      ))}
    </>
  );
};
