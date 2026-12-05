import React, { useEffect, useState } from "react";
import { Alert, Breadcrumb, Button, Col, Descriptions, Row, Spin } from "antd";
import { PluginBrandCard } from "./plugin_brand_card";
import { PluginModelCard } from "./plugin_model_card";
import { PluginSetupSubview } from "./plugin_install_view";
import { listAvailablePlugins, type PluginSetupValues } from "../../../services/plugins";
import { getApiErrorMessage } from "../../../utils/apiErrors";

export interface PluginBrowserProps {
  // Called with the chosen model and its filled-in setup form. What
  // "installing" means is the caller's business — Settings swaps the
  // plugin on the existing alarm, the setup wizard creates the alarm.
  // Reject to show the error on the setup form.
  onInstall: (model: PluginModel, values: PluginSetupValues) => Promise<void>;
  // Name of the plugin that's running now, so its model can say so.
  activePluginName?: string | null;
}

// Lets the user find their alarm panel's plugin (manufacturer, then model),
// read about it, and fill in its setup steps.
//
// The four views, in order:
//   manufacturers -> models of one manufacturer -> one model's details -> setup form
export const PluginBrowser: React.FC<PluginBrowserProps> = ({ onInstall, activePluginName }) => {
  const [manufacturers, setManufacturers] = useState<PluginManufacturer[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [manufacturer, setManufacturer] = useState<PluginManufacturer | null>(null);
  const [model, setModel] = useState<PluginModel | null>(null);
  const [showSetupForm, setShowSetupForm] = useState(false);

  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState<string | null>(null);

  useEffect(() => {
    listAvailablePlugins()
      .then(setManufacturers)
      .catch((err) => setLoadError(getApiErrorMessage(err, "Failed to load plugins.")));
  }, []);

  const handleInstall = async (values: PluginSetupValues) => {
    if (!model) return;
    setInstalling(true);
    setInstallError(null);
    try {
      await onInstall(model, values);
      // Back to the model's details, which now show it as active.
      setShowSetupForm(false);
    } catch (err) {
      setInstallError(getApiErrorMessage(err, "Failed to install the plugin."));
    } finally {
      setInstalling(false);
    }
  };

  if (loadError) return <Alert type="error" title={loadError} showIcon />;
  if (manufacturers === null) {
    return (
      <div style={{ textAlign: "center", padding: 32 }}>
        <Spin size="large" />
      </div>
    );
  }
  if (manufacturers.length === 0) return <Alert type="info" title="No plugins available." showIcon />;

  // Setup form: takes over the whole browser until installed or cancelled.
  if (model && showSetupForm) {
    return (
      <>
        {installError && <Alert type="error" title={installError} showIcon style={{ marginBottom: 16 }} />}
        <PluginSetupSubview
          model={model}
          loading={installing}
          onInstall={handleInstall}
          onClose={() => {
            setShowSetupForm(false);
            setInstallError(null);
          }}
        />
      </>
    );
  }

  const backToManufacturers = () => {
    setManufacturer(null);
    setModel(null);
  };

  return (
    <>
      <Breadcrumb
        style={{ marginBottom: 16 }}
        items={[
          { title: manufacturer ? <a onClick={backToManufacturers}>Manufacturers</a> : "Manufacturers" },
          ...(manufacturer
            ? [{ title: model ? <a onClick={() => setModel(null)}>{manufacturer.manufacturer}</a> : manufacturer.manufacturer }]
            : []),
          ...(model ? [{ title: model.name }] : []),
        ]}
      />

      {!manufacturer && (
        <Row gutter={[16, 16]}>
          {manufacturers.map((m) => (
            <Col key={m.manufacturer} xs={24} sm={12} md={8} lg={6}>
              <PluginBrandCard manufacturer={m.manufacturer} models={m.models} onClick={() => setManufacturer(m)} />
            </Col>
          ))}
        </Row>
      )}

      {manufacturer && !model && (
        <Row gutter={[16, 16]}>
          {manufacturer.models.map((m) => (
            <Col key={m.module_path} xs={24} sm={12} md={8} lg={6}>
              <PluginModelCard model={m} onClick={setModel} />
            </Col>
          ))}
        </Row>
      )}

      {manufacturer && model && (
        <PluginDetails
          manufacturer={manufacturer}
          model={model}
          isActive={!!activePluginName && activePluginName === model.manifest?.name}
          onSetUp={() => setShowSetupForm(true)}
        />
      )}
    </>
  );
};

// What we know about one plugin, plus the button that opens its setup form.
const PluginDetails: React.FC<{
  manufacturer: PluginManufacturer;
  model: PluginModel;
  isActive: boolean;
  onSetUp: () => void;
}> = ({ manufacturer, model, isActive, onSetUp }) => {
  const manifest = model.manifest;

  return (
    <div className="plugin-page-main">
      {isActive && <Alert type="success" title="This plugin is currently active." showIcon />}

      <Descriptions bordered column={1} size="small">
        <Descriptions.Item label="Manufacturer">{manufacturer.manufacturer}</Descriptions.Item>
        {manifest && (
          <>
            <Descriptions.Item label="Plugin">{manifest.name}</Descriptions.Item>
            <Descriptions.Item label="Version">{manifest.version}</Descriptions.Item>
            <Descriptions.Item label="Author">{manifest.author}</Descriptions.Item>
            <Descriptions.Item label="Connection">{manifest.connectionType}</Descriptions.Item>
            {manifest.description && (
              <Descriptions.Item label="Description">{manifest.description}</Descriptions.Item>
            )}
            {manifest.dependencies.length > 0 && (
              <Descriptions.Item label="Dependencies">{manifest.dependencies.join(", ")}</Descriptions.Item>
            )}
          </>
        )}
      </Descriptions>

      {/* Plugins without a manifest can't be loaded by the backend. */}
      {manifest ? (
        <div>
          <Button type="primary" onClick={onSetUp}>
            {isActive ? "Reconfigure" : "Set up this panel"}
          </Button>
        </div>
      ) : (
        <Alert type="warning" title="This plugin has no manifest and can't be installed." showIcon />
      )}
    </div>
  );
};
