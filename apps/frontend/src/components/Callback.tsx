import { useState } from "react";

const Callback = ({ onGetBackgroundColor, onGetTextColor }: { onGetBackgroundColor: (color: string) => void, onGetTextColor: (textColor: string) => void }) => {

    const [actionColor, setActionColor] = useState("indigo");
    const [actionTextColor, setActionTextColor] = useState("lime");

    const handleColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setActionColor(value);
        onGetBackgroundColor(value);
    };
    const handleTextColorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const value = e.target.value;
        setActionTextColor(value);
        onGetTextColor(value);
    };

    return (
        <>
            <div className="callback">
                <label htmlFor="color-input" style={{ color: actionTextColor }}>Колір фону: </label>
                <input type="text" id="color-input" aria-label="Color input" value={actionColor} onChange={handleColorChange} placeholder="Введіть колір фону" />
            </div>
            <div className="callback-text">
                <label htmlFor="text-color-input" style={{ color: actionTextColor }}>Колір тексту: </label>
                <input type="text" id="text-color-input" aria-label="Text color input" value={actionTextColor} onChange={handleTextColorChange} placeholder="Введіть колір тексту" />
            </div>
        </>
    );
};

export default Callback;