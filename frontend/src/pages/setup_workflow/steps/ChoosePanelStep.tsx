import React from "react";
import { Button, Typography } from "antd";
import { PluginBrowser } from "../../settings/plugins_settings_ui/plugin_browser";
import { attachPlugin, type PluginSetupValues } from "../../../services/plugins";

const { Paragraph } = Typography;

// Pick the panel's manufacturer and model, then fill in its plugin's setup
// steps (serial port, codes, ...). Installing creates the alarm with the
// name chosen in the previous step and starts the plugin.
export const ChoosePanelStep: React.FC<{
  alarmName: string;
  onInstalled: (pluginName: string) => void;
  onBack: () => void;
  onSkip: () => void;
}> = ({ alarmName, onInstalled, onBack, onSkip }) => {
  const handleInstall = async (model: PluginModel, values: PluginSetupValues) => {
    // Errors propagate to PluginBrowser, which shows them on the setup form.
    const pluginName = await attachPlugin(model.module_path, values, alarmName);
    onInstalled(pluginName);
  };

  return (
    <>
      <Paragraph>Which alarm panel do you have?</Paragraph>
      <PluginBrowser onInstall={handleInstall} />
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 24 }}>
        <Button onClick={onBack}>Back</Button>
        <Button type="link" onClick={onSkip}>
          Skip for now
        </Button>
      </div>
    </>
  );
};
