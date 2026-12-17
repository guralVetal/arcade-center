import ConverterQRCode from "../components/ConverterQRCode.js";
import TopPanel from "../components/TopPanel.js";

const ConverterToQRCodePage = () => {
  return (
    <div className="QRCode-tab">
      <TopPanel />
      <h1>Converter to QR Code</h1>
      <ConverterQRCode />
    </div>
  );
};

export default ConverterToQRCodePage;
