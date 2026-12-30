import { AppError } from "../errors/appError.js";
import { ErrorCodes } from "../errors/errorCode.js";
import { HouseholdRole } from "../generated/prisma/client.js";
import { IHouseholdRepository } from "../interfaces/household.repository.interface.js";
import { IUserRepository } from "../interfaces/user.repository.interface.js";
import {
  CreateInput,
  UpdateInput,
  AddMemberInput,
  AddIngredientInput,
  UpdateIngredientInput,
  AddShoppingListItemInput,
  UpdateShoppingListItemInput,
} from "../validators/households.schema.js";

export class HouseholdsService {
  constructor(
    private repo: IHouseholdRepository,
    private userRepo: IUserRepository
  ) {}

  async create(data: CreateInput, userId: string) {
    const result = await this.repo.create(data.name, userId);
    return { result };
  }

  async getMine(userId: string) {
    const result = await this.repo.findManyForUser(userId);
    return { data: result };
  }

  async get(id: string, userId: string) {
    await this.assertMember(id, userId);
    const result = await this.repo.findById(id);
    if (!result) {
      throw new AppError(ErrorCodes.HOUSEHOLD_NOT_FOUND);
    }
    return { result };
  }

  async update(id: string, data: UpdateInput, userId: string) {
    await this.assertOwner(id, userId);
    const result = await this.repo.update(id, data.name);
    return { result };
  }

  async delete(id: string, userId: string) {
    await this.assertOwner(id, userId);
    await this.repo.delete(id);
  }

  // Adds someone without asking them. Kept for the current version of the app;
  // to be removed once it uses invitations (see invite below).
  async addMember(id: string, data: AddMemberInput, userId: string) {
    await this.assertMember(id, userId);
    const user = await this.findFutureMember(id, data.username);
    // They weren't asked: the others can't see their diet until they agree.
    const result = await this.repo.addMember(id, user.id, "MEMBER", false);
    return { result };
  }

  async updateMemberRole(id: string, targetUserId: string, role: HouseholdRole, requesterId: string) {
    await this.assertOwner(id, requesterId);
    const target = await this.repo.findMember(id, targetUserId);
    if (!target) {
      throw new AppError(ErrorCodes.NOT_MEMBER);
    }
    if (target.role === "OWNER" && role === "MEMBER") {
      await this.assertNotLastOwner(id);
    }
    const result = await this.repo.updateMemberRole(id, targetUserId, role);
    return { result };
  }

  async invite(id: string, data: AddMemberInput, userId: string) {
    await this.assertMember(id, userId);
    const user = await this.findFutureMember(id, data.username);
    const pending = await this.repo.findInvitations({ householdId: id, userId: user.id });
    if (pending.length > 0) {
      throw new AppError(ErrorCodes.ALREADY_INVITED);
    }
    const result = await this.repo.createInvitation(id, user.id, userId);
    return { result };
  }

  async listInvitations(id: string, userId: string) {
    await this.assertMember(id, userId);
    return { data: await this.repo.findInvitations({ householdId: id }) };
  }

  async cancelInvitation(id: string, invitationId: number, userId: string) {
    await this.assertMember(id, userId);
    const invitation = await this.repo.findInvitation(invitationId);
    if (!invitation || invitation.householdId !== id) {
      throw new AppError(ErrorCodes.INVITATION_NOT_FOUND);
    }
    await this.repo.deleteInvitation(invitationId);
  }

  async listMyInvitations(userId: string) {
    return { data: await this.repo.findInvitations({ userId }) };
  }

  async acceptInvitation(invitationId: number, userId: string) {
    const { householdId } = await this.findMyInvitation(invitationId, userId);
    const result = await this.repo.addMember(householdId, userId, "MEMBER", true);
    return { result };
  }

  async declineInvitation(invitationId: number, userId: string) {
    await this.findMyInvitation(invitationId, userId);
    await this.repo.deleteInvitation(invitationId);
  }

  async removeMember(id: string, targetUserId: string, requesterId: string) {
    const requesterMembership = await this.assertMember(id, requesterId);
    const isSelf = targetUserId === requesterId;
    if (!isSelf && requesterMembership.role !== "OWNER") {
      throw new AppError(ErrorCodes.FORBIDDEN);
    }

    const target = await this.repo.findMember(id, targetUserId);
    if (!target) {
      throw new AppError(ErrorCodes.NOT_MEMBER);
    }

    if (target.role === "OWNER") {
      await this.assertNotLastOwner(id);
    }

    await this.repo.removeMember(id, targetUserId);
  }

  async listIngredients(id: string, userId: string) {
    await this.assertMember(id, userId);
    const data = await this.repo.findIngredients(id);
    return { data };
  }

  async addIngredient(id: string, data: AddIngredientInput, userId: string) {
    await this.assertMember(id, userId);
    const result = await this.repo.upsertIngredient(id, data.ingredientId, data.unitId, data.quantity);
    return { result };
  }

  async updateIngredient(id: string, ingredientId: number, data: UpdateIngredientInput, userId: string) {
    await this.assertMember(id, userId);
    const existing = await this.repo.findIngredient(id, ingredientId);
    if (!existing) {
      throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
    }
    const result = await this.repo.upsertIngredient(
      id,
      ingredientId,
      data.unitId ?? existing.unitId,
      data.quantity ?? existing.quantity
    );
    return { result };
  }

  async removeIngredient(id: string, ingredientId: number, userId: string) {
    await this.assertMember(id, userId);
    const existing = await this.repo.findIngredient(id, ingredientId);
    if (!existing) {
      throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
    }
    await this.repo.removeIngredient(id, ingredientId);
  }

  async listUstensils(id: string, userId: string) {
    await this.assertMember(id, userId);
    const data = await this.repo.findUstensils(id);
    return { data };
  }

  async addUstensil(id: string, ustensilId: number, userId: string) {
    await this.assertMember(id, userId);
    const result = await this.repo.addUstensil(id, ustensilId);
    return { result };
  }

  async removeUstensil(id: string, ustensilId: number, userId: string) {
    await this.assertMember(id, userId);
    const existing = await this.repo.findUstensil(id, ustensilId);
    if (!existing) {
      throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
    }
    await this.repo.removeUstensil(id, ustensilId);
  }

  async listShoppingListItems(id: string, userId: string) {
    await this.assertMember(id, userId);
    const data = await this.repo.findShoppingListItems(id);
    return { data };
  }

  async addShoppingListItem(id: string, data: AddShoppingListItemInput, userId: string) {
    await this.assertMember(id, userId);
    const result = await this.repo.createShoppingListItem(id, userId, data);
    return { result };
  }

  async updateShoppingListItem(id: string, itemId: number, data: UpdateShoppingListItemInput, userId: string) {
    await this.assertMember(id, userId);
    const existing = await this.repo.findShoppingListItem(id, itemId);
    if (!existing) {
      throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
    }
    const result = await this.repo.updateShoppingListItem(itemId, data);
    return { result };
  }

  async removeShoppingListItem(id: string, itemId: number, userId: string) {
    await this.assertMember(id, userId);
    const existing = await this.repo.findShoppingListItem(id, itemId);
    if (!existing) {
      throw new AppError(ErrorCodes.RESOURCE_NOT_FOUND);
    }
    await this.repo.deleteShoppingListItem(itemId);
  }

  async removeCheckedShoppingListItems(id: string, userId: string) {
    await this.assertMember(id, userId);
    const removed = await this.repo.deleteCheckedShoppingListItems(id);
    return { removed };
  }

  private async findFutureMember(householdId: string, username: string) {
    // Someone's own meal plan: to share one, they create a household.
    if ((await this.repo.findById(householdId))?.personalForId) {
      throw new AppError(ErrorCodes.FORBIDDEN);
    }
    const user = await this.userRepo.findByUsername(username);
    if (!user) {
      throw new AppError(ErrorCodes.USER_NOT_FOUND);
    }
    const existing = await this.repo.findMember(householdId, user.id);
    if (existing) {
      throw new AppError(ErrorCodes.ALREADY_MEMBER);
    }
    return user;
  }

  private async findMyInvitation(invitationId: number, userId: string) {
    const invitation = await this.repo.findInvitation(invitationId);
    if (!invitation || invitation.userId !== userId) {
      throw new AppError(ErrorCodes.INVITATION_NOT_FOUND);
    }
    return invitation;
  }

  private async assertNotLastOwner(householdId: string) {
    if ((await this.repo.countOwners(householdId)) <= 1) {
      throw new AppError(ErrorCodes.HOUSEHOLD_LAST_OWNER);
    }
  }

  private async assertMember(householdId: string, userId: string) {
    const membership = await this.repo.findMember(householdId, userId);
    if (!membership) {
      throw new AppError(ErrorCodes.FORBIDDEN);
    }
    return membership;
  }

  private async assertOwner(householdId: string, userId: string) {
    const membership = await this.assertMember(householdId, userId);
    if (membership.role !== "OWNER") {
      throw new AppError(ErrorCodes.FORBIDDEN);
    }
    return membership;
  }
}
