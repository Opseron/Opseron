import type { Meta, StoryObj } from "@storybook/react";
import { Badge } from "./Badge";

const meta: Meta<typeof Badge> = {
  title: "UI/Badge",
  component: Badge,
  tags: ["autodocs"],
  argTypes: {
    color: {
      control: "select",
      options: [
        "blue", "green", "yellow", "orange", "red", "gray", "purple", "teal",
        "primary", "success", "warning", "danger", "info", "neutral",
        "active", "pending", "closed", "draft", "open", "new", "won", "lost", "critical",
      ] } } };

export default meta;
type Story = StoryObj<typeof Badge>;

export const Default: Story = {
  args: { color: "gray", children: "Draft" } };

export const Active: Story = {
  args: { color: "active", children: "Active" } };

export const Pending: Story = {
  args: { color: "pending", children: "Pending" } };

export const Critical: Story = {
  args: { color: "critical", children: "Critical" } };

export const AllColors: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
      <Badge color="blue">Blue</Badge>
      <Badge color="green">Green</Badge>
      <Badge color="yellow">Yellow</Badge>
      <Badge color="orange">Orange</Badge>
      <Badge color="red">Red</Badge>
      <Badge color="gray">Gray</Badge>
      <Badge color="purple">Purple</Badge>
      <Badge color="teal">Teal</Badge>
      <Badge color="success">Success</Badge>
      <Badge color="warning">Warning</Badge>
      <Badge color="danger">Danger</Badge>
      <Badge color="info">Info</Badge>
      <Badge color="active">Active</Badge>
      <Badge color="pending">Pending</Badge>
      <Badge color="closed">Closed</Badge>
      <Badge color="critical">Critical</Badge>
      <Badge color="won">Won</Badge>
      <Badge color="lost">Lost</Badge>
    </div>
  ) };
