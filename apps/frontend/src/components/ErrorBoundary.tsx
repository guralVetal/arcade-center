import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button, Result } from "antd";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("ErrorBoundary caught:", error, info.componentStack);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  private handleReload = () => {
    window.location.reload();
  };

  override render() {
    if (this.state.error) {
      return (
        <Result
          status="error"
          title="Щось пішло не так"
          subTitle={this.state.error.message}
          extra={[
            <Button key="reset" type="primary" onClick={this.handleReset}>
              Спробувати ще
            </Button>,
            <Button key="reload" onClick={this.handleReload}>
              Перезавантажити сторінку
            </Button>,
          ]}
        />
      );
    }
    return this.props.children;
  }
}
