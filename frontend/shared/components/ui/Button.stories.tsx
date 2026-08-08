import type { Meta, StoryObj } from "@storybook/react";
import { Button } from "./Button";

const meta: Meta<typeof Button> = {
  title: "UI/Button",
  component: Button,
  tags: ["autodocs"],
  argTypes: {
    variant: {
      control: "select",
      options: ["primary", "secondary", "neutral", "ghost", "danger", "success", "outline"] },
    size: {
      control: "select",
      options: ["xs", "sm", "md", "lg", "icon"] },
    loading: { control: "boolean" },
    disabled: { control: "boolean" } } };

export default meta;
type Story = StoryObj<typeof Button>;

export const Primary: Story = {
  args: { variant: "primary", children: "Save Changes" } };

export const Secondary: Story = {
  args: { variant: "secondary", children: "Cancel" } };

export const Danger: Story = {
  args: { variant: "danger", children: "Delete" } };

export const Ghost: Story = {
  args: { variant: "ghost", children: "More options" } };

export const Loading: Story = {
  args: { variant: "primary", loading: true, children: "Saving…" } };

export const Disabled: Story = {
  args: { variant: "primary", disabled: true, children: "Unavailable" } };

export const Small: Story = {
  args: { variant: "neutral", size: "sm", children: "Small" } };

export const AllVariants: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
      <Button variant="primary">Primary</Button>
      <Button variant="secondary">Secondary</Button>
      <Button variant="neutral">Neutral</Button>
      <Button variant="ghost">Ghost</Button>
      <Button variant="danger">Danger</Button>
      <Button variant="success">Success</Button>
      <Button variant="outline">Outline</Button>
    </div>
  ) };
