import { Card } from "antd";
import { useState } from "react";
import Callback from "../components/Callback.js";

export const ExamplePage3 = () => {
    const [UIcolor, setUIcolor] = useState("indigo");
    const [UITextColor, setUITextColor] = useState("lime");

    const getBackgroundColor = (color: string) => {
        setUIcolor(color);
    }
    const getTextColor = (textColor: string) => {
        setUITextColor(textColor);
    }

    return (
        <>
            <h2>Приклади: </h2>
            <div className="example-page-cards example-page-body" >
                <Card title="Передача даних від батька до дитини через пропси" className="card-new" style={{ backgroundColor: UIcolor, color: UITextColor }}>
                    <p>Hello World</p>
                    <Callback onGetBackgroundColor={getBackgroundColor} onGetTextColor={getTextColor} />
                </Card>
            </div>
        </>
    );
};                                                                                                                                               