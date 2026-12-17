import { useAppSelector } from "../store/hooks.js";

interface InputFieldProps {
  text: string;
  handleInput: (value: string) => void;
  handleSubmit: () => void;
}

const InputField = ({ text, handleInput, handleSubmit }: InputFieldProps) => {
  const theme = useAppSelector((state) => state.theme.theme);
  return (
    <label>
      <input
        className={theme === "dark" ? "dark-theme" : "light-theme"}
        value={text}
        onChange={(e) => handleInput(e.target.value)}
      />
      <button
        className={theme === "dark" ? "dark-theme" : "light-theme"}
        onClick={handleSubmit}
      >
        Add Todo
      </button>
    </label>
  );
};

export default InputField;
