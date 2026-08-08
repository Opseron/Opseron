import type { Preview } from "@storybook/react";
import "../styles/global.css";
import "../styles/components.css";
import "../styles/utilities.css";

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    backgrounds: {
      default: "light",
      values: [
        { name: "light", value: "var(--op-gray-100)" },
        { name: "night-shift", value: "var(--op-text)" },
        { name: "white", value: "var(--op-bg)" },
      ],
    },
  },
  globalTypes: {
    theme: {
      description: "Global theme",
      defaultValue: "light",
      toolbar: {
        title: "Theme",
        icon: "circlehollow",
        items: [
          { value: "light", title: "Light" },
          { value: "night-shift", title: "Night Shift" },
        ],
        dynamicTitle: true,
      },
    },
  },
  decorators: [
    (Story, context) => {
      const theme = context.globals.theme ?? "light";
      if (typeof document !== "undefined") {
        if (theme === "night-shift") {
          document.documentElement.setAttribute("data-theme", "night-shift");
        } else {
          document.documentElement.removeAttribute("data-theme");
        }
      }
      return Story();
    },
  ],
};

export default preview;